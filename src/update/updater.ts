import { useEffect, useSyncExternalStore } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { desktop, errorText } from "@/agent/bridge";
import { texts } from "@/i18n";

/**
 * Atualização automática como máquina de estados explícita. A tela só lê o estado; quem muda é `send`, que aplica
 * a tabela abaixo. Evento fora da tabela é ignorado (por exemplo, um "verificar" no meio de um download).
 *
 *   idle|upToDate|error --check--> checking --found--> available --download--> downloading --downloaded--> ready
 *   checking --none--> upToDate        ready --install--> installing (o Windows fecha o app e o instalador reabre)
 *   checking|downloading|installing --fail--> error
 *   error (no download ou na instalação) --download--> downloading
 *
 * Todo erro tem saída: verificar de novo vale para qualquer um, e baixar de novo vale para os dois que já têm uma
 * versão. Uma instalação que falha também recomeça pelo download, porque o plugin descarta o pacote baixado ao
 * tentar instalar.
 */
export type UpdateState =
  | { status: "idle" }
  | { status: "checking"; manual: boolean }
  | { status: "upToDate"; checkedAt: number }
  | { status: "available"; version: string; notes?: string }
  | { status: "downloading"; version: string; notes?: string; received: number; total?: number }
  | { status: "ready"; version: string; notes?: string }
  | { status: "installing"; version: string }
  | { status: "error"; during: "check" | "download" | "install"; message: string; version?: string };

type UpdateEvent =
  | { type: "check"; manual: boolean }
  | { type: "found"; version: string; notes?: string }
  | { type: "none" }
  | { type: "download" }
  | { type: "progress"; received: number; total?: number }
  | { type: "downloaded" }
  | { type: "install" }
  | { type: "fail"; message: string };

/** Dá para procurar uma versão agora. Com uma atualização encontrada, baixando ou pronta, a busca não a atropela. */
export const canCheck = (state: UpdateState) => state.status === "idle" || state.status === "upToDate" || state.status === "error";

export function transition(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event.type) {
    case "check":
      return canCheck(state) ? { status: "checking", manual: event.manual } : state;
    case "found":
      return state.status === "checking" ? { status: "available", version: event.version, notes: event.notes } : state;
    case "none":
      return state.status === "checking" ? { status: "upToDate", checkedAt: Date.now() } : state;
    case "download":
      if (state.status === "available") return { status: "downloading", version: state.version, notes: state.notes, received: 0 };
      if (state.status === "error" && state.during !== "check" && state.version) return { status: "downloading", version: state.version, received: 0 };
      return state;
    case "progress":
      return state.status === "downloading" ? { ...state, received: event.received, total: event.total ?? state.total } : state;
    case "downloaded":
      return state.status === "downloading" ? { status: "ready", version: state.version, notes: state.notes } : state;
    case "install":
      return state.status === "ready" ? { status: "installing", version: state.version } : state;
    case "fail": {
      const during = state.status === "checking" ? "check" : state.status === "downloading" ? "download" : state.status === "installing" ? "install" : null;
      if (!during) return state;
      return { status: "error", during, message: event.message, version: "version" in state ? state.version : undefined };
    }
  }
}

const t = texts({
  en: {
    noServer: "the update server didn't respond.",
    badSignature: "the update's signature doesn't match, so it wasn't installed.",
    timeout: "the connection took too long.",
    offline: "no internet connection.",
  },
  "pt-BR": {
    noServer: "o servidor de atualizações não respondeu.",
    badSignature: "a assinatura da atualização não confere, então ela não foi instalada.",
    timeout: "a conexão demorou demais.",
    offline: "sem conexão com a internet.",
  },
  es: {
    noServer: "el servidor de actualizaciones no respondió.",
    badSignature: "la firma de la actualización no coincide, así que no se instaló.",
    timeout: "la conexión tardó demasiado.",
    offline: "sin conexión a internet.",
  },
});

/** O plugin responde em inglês técnico; os erros que a pessoa pode ver ganham uma frase simples no idioma do app. */
function friendly(error: unknown): string {
  const text = errorText(error);
  if (/valid release JSON|did not respond|404/i.test(text)) return t().noServer;
  if (/signature/i.test(text)) return t().badSignature;
  if (/timed out|timeout/i.test(text)) return t().timeout;
  if (/dns|connect|network|offline/i.test(text)) return t().offline;
  return text;
}

let state: UpdateState = { status: "idle" };
let pending: Update | null = null;
let lastCheck = 0;
const listeners = new Set<() => void>();

function send(event: UpdateEvent) {
  const next = transition(state, event);
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export async function checkForUpdate(manual = false) {
  if (!desktop) return;
  const before = state;
  send({ type: "check", manual });
  if (state === before) return;
  lastCheck = Date.now();
  try {
    const update = await check({ timeout: 20_000 });
    // A busca anterior pode ter deixado um pacote baixado na memória (erro no download ou na instalação).
    void pending?.close().catch(() => undefined);
    pending = update;
    if (update) send({ type: "found", version: update.version, notes: update.body ?? undefined });
    else send({ type: "none" });
  } catch (error) {
    send({ type: "fail", message: friendly(error) });
  }
}

export async function downloadUpdate() {
  if (!pending) return;
  const before = state;
  send({ type: "download" });
  if (state === before) return;
  let received = 0;
  let total: number | undefined;
  try {
    await pending.download(event => {
      if (event.event === "Started") total = event.data.contentLength ?? undefined;
      if (event.event === "Progress") received += event.data.chunkLength;
      send({ type: "progress", received, total });
    });
    send({ type: "downloaded" });
  } catch (error) {
    send({ type: "fail", message: friendly(error) });
  }
}

/** No Windows o instalador fecha o app sozinho e o reabre no fim; nos outros sistemas, reinicia aqui. */
export async function installUpdate() {
  if (!pending) return;
  const before = state;
  send({ type: "install" });
  if (state === before) return;
  try {
    await pending.install();
    await relaunch();
  } catch (error) {
    send({ type: "fail", message: friendly(error) });
  }
}

const EVERY = 30 * 60 * 1000;
const ON_FOCUS_AFTER = 10 * 60 * 1000;

/** Procura atualização ao abrir, a cada 30 minutos e ao voltar para a janela se a última busca tiver mais de 10. */
export function useAutoUpdate(enabled: boolean) {
  useEffect(() => {
    if (!desktop || !enabled) return;
    const first = window.setTimeout(() => void checkForUpdate(), 5000);
    const every = window.setInterval(() => void checkForUpdate(), EVERY);
    const onFocus = () => Date.now() - lastCheck > ON_FOCUS_AFTER && void checkForUpdate();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled]);
}

const VERSION_KEY = "opendoo:lastVersion";

/** Versão em uso e, logo depois de uma atualização, a versão anterior (para avisar uma vez). */
export function useAppVersion(): { version: string | null; updatedFrom: string | null } {
  const version = useSyncExternalStore(subscribeVersion, () => versionInfo.version);
  const updatedFrom = useSyncExternalStore(subscribeVersion, () => versionInfo.updatedFrom);
  return { version, updatedFrom };
}

const versionInfo: { version: string | null; updatedFrom: string | null } = { version: null, updatedFrom: null };
const versionListeners = new Set<() => void>();
function subscribeVersion(listener: () => void) {
  versionListeners.add(listener);
  return () => versionListeners.delete(listener);
}

if (desktop) {
  getVersion()
    .then(version => {
      let previous: string | null = null;
      try {
        previous = localStorage.getItem(VERSION_KEY);
        localStorage.setItem(VERSION_KEY, version);
      } catch {
        /* sem armazenamento: só não avisa */
      }
      versionInfo.version = version;
      versionInfo.updatedFrom = previous && previous !== version ? previous : null;
      for (const listener of versionListeners) listener();
    })
    .catch(() => undefined);
}

export function dismissUpdatedNotice() {
  versionInfo.updatedFrom = null;
  for (const listener of versionListeners) listener();
}
