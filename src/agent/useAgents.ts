import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AgentId } from "@/data/agents";
import {
  agentSignIn,
  agentStatus,
  agentUsage,
  cancelAgentInstall,
  cancelAgentSignIn,
  errorText,
  installAgent,
  isCancelled,
  scanAgents,
  uninstallAgent,
  type AgentFound,
  type AgentUsage,
  type AgentStatus,
  type InstallEvent,
  type ModelOption,
} from "./bridge";
import { friendlyError } from "./errors";

/** Detecção, instalação e login dos agentes, de verdade (src-tauri/src/agents.rs e agent_install.rs). */

// ---------- Quais agentes estão instalados ----------

let scanCache: { at: number; found: AgentFound[] } | null = null;
/** A busca em andamento, dividida por todas as grades montadas: cada uma roda os programas para ver a versão. */
let scanning: Promise<AgentFound[]> | null = null;
/** Quem mostra a grade escuta aqui: instalar, remover ou "Já instalei" num painel atualiza os cartões também. */
const scanListeners = new Set<() => void>();

function scan(): Promise<AgentFound[]> {
  if (scanCache && Date.now() - scanCache.at < 60_000) return Promise.resolve(scanCache.found);
  if (scanning) return scanning;
  const current: Promise<AgentFound[]> = scanAgents().then(
    found => {
      if (scanning === current) scanCache = { at: Date.now(), found };
      return found;
    },
  );
  scanning = current;
  void current.catch(() => undefined).finally(() => {
    if (scanning === current) scanning = null;
  });
  return current;
}

/** Algo mudou num agente: esquece a busca anterior (feita ou em andamento), procura de novo e avisa a grade. */
function agentsChanged() {
  scanCache = null;
  scanning = null;
  for (const listener of scanListeners) listener();
}

/** Quais agentes estão instalados. Rápido: não confere login. */
export function useAgentScan() {
  const [found, setFound] = useState<Map<AgentId, AgentFound> | null>(() => (scanCache ? new Map(scanCache.found.map(f => [f.id, f])) : null));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // Uma busca de antes de "algo mudou" pode responder depois da nova e não pode sobrescrevê-la.
    let latest = 0;
    const run = () => {
      const mine = ++latest;
      const current = () => live && mine === latest;
      return scan().then(
        list => {
          if (!current()) return;
          setFound(new Map(list.map(f => [f.id, f])));
          setError(null);
        },
        reason => {
          if (!current()) return;
          setFound(new Map());
          setError(friendlyError(reason));
        },
      );
    };
    void run();
    const listener = () => void run();
    scanListeners.add(listener);
    return () => {
      live = false;
      scanListeners.delete(listener);
    };
  }, []);

  return { found, error, rescan: agentsChanged };
}

// ---------- Um agente: estado, instalação e login ----------

const status = (id: AgentId): Promise<AgentStatus> => agentStatus(id);

/** O uso do plano, perguntado ao agente na hora. */
export const planUsage = (id: AgentId): Promise<AgentUsage> => agentUsage(id);

// ---------- Os modelos de cada agente ----------

type ModelList = { models: ModelOption[]; defaultModel: string | null };

/**
 * A última lista de modelos que cada agente informou, para o seletor dos chats. Guardada entre aberturas: perguntar ao
 * agente abre o CLI e leva alguns segundos, então o seletor mostra a lista guardada e confere de novo uma vez por sessão.
 */
const modelsKey = "opendoo:agent-models";
let modelCache: Partial<Record<AgentId, ModelList>> = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(modelsKey) ?? "null") as unknown;
    return saved && typeof saved === "object" ? (saved as Partial<Record<AgentId, ModelList>>) : {};
  } catch {
    return {};
  }
})();
const modelListeners = new Set<() => void>();
/** Quem já foi conferido nesta sessão (ou está sendo). */
const modelsChecked = new Set<AgentId>();

function rememberModels(id: AgentId, { models, defaultModel }: AgentStatus) {
  modelsChecked.add(id);
  const previous = modelCache[id];
  if (previous && JSON.stringify(previous) === JSON.stringify({ models, defaultModel })) return;
  modelCache = { ...modelCache, [id]: { models, defaultModel } };
  try {
    localStorage.setItem(modelsKey, JSON.stringify(modelCache));
  } catch {
    // Sem espaço: a lista só vale nesta sessão.
  }
  for (const listener of modelListeners) listener();
}

function subscribeModels(listener: () => void) {
  modelListeners.add(listener);
  return () => modelListeners.delete(listener);
}

/** Os modelos do agente (`null` enquanto não se sabe). Confere com o agente uma vez por sessão. */
export function useAgentModels(id: AgentId): ModelList | null {
  const list = useSyncExternalStore(subscribeModels, () => modelCache[id] ?? null);
  useEffect(() => {
    if (modelsChecked.has(id)) return;
    modelsChecked.add(id);
    status(id).then(
      next => rememberModels(id, next),
      () => modelsChecked.delete(id),
    );
  }, [id]);
  return list;
}

export type SignInState = { phase: "idle" } | { phase: "waiting"; url?: string } | { phase: "failed"; error: string };

export type InstallState =
  | { phase: "idle" }
  | { phase: "running"; event: InstallEvent | null }
  /** Terminou. `updated: false`: já estava na versão mais nova. */
  | { phase: "done"; version: string; updated: boolean }
  | { phase: "failed"; error: string };

/** O estado de um agente (instalado, versão, login), a instalação pelo OpenDoo e o login pelo próprio agente. Quem usa troca de agente pela `key`. */
export function useAgentStatus(id: AgentId) {
  const [current, setCurrent] = useState<AgentStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [signIn, setSignIn] = useState<SignInState>({ phase: "idle" });
  const [install, setInstall] = useState<InstallState>({ phase: "idle" });
  // Respostas de uma conferência antiga (outro agente escolhido no meio) não podem sobrescrever a atual.
  const ticket = useRef(0);

  /** Confere de novo. Só muda o estado depois da resposta, e respostas de uma conferência antiga são ignoradas. */
  const load = useCallback(async () => {
    const mine = ++ticket.current;
    let next: AgentStatus;
    try {
      next = await status(id);
      rememberModels(id, next);
    } catch (error) {
      next = { installed: false, path: null, version: null, managed: false, signedIn: null, account: null, plan: null, detail: friendlyError(error), models: [], defaultModel: null };
    }
    if (ticket.current !== mine) return;
    setCurrent(next);
    setChecking(false);
  }, [id]);

  const refresh = useCallback(() => {
    setChecking(true);
    agentsChanged();
    return load();
  }, [load]);

  useEffect(() => {
    const tickets = ticket;
    void load();
    return () => {
      tickets.current++;
    };
  }, [load]);

  const startInstall = useCallback(async () => {
    setInstall({ phase: "running", event: null });
    const onEvent = (event: InstallEvent) => setInstall({ phase: "running", event });
    try {
      const outcome = await installAgent(id, onEvent);
      setInstall({ phase: "done", version: outcome.version, updated: outcome.updated });
      await refresh();
    } catch (error) {
      const text = errorText(error);
      setInstall(isCancelled(text) ? { phase: "idle" } : { phase: "failed", error: friendlyError(text) });
    }
  }, [id, refresh]);

  const cancelInstall = useCallback(() => {
    void cancelAgentInstall(id).catch(() => undefined);
  }, [id]);

  /** Remove só a cópia do OpenDoo. */
  const uninstall = useCallback(async () => {
    try {
      await uninstallAgent(id);
      setInstall({ phase: "idle" });
    } catch (error) {
      setInstall({ phase: "failed", error: friendlyError(error) });
    }
    await refresh();
  }, [id, refresh]);

  const startSignIn = useCallback(async (api = false) => {
    setSignIn({ phase: "waiting" });
    try {
      await agentSignIn(id, event => setSignIn({ phase: "waiting", url: event.url }), api);
      setSignIn({ phase: "idle" });
      await refresh();
    } catch (error) {
      const text = errorText(error);
      setSignIn(isCancelled(text) ? { phase: "idle" } : { phase: "failed", error: friendlyError(text) });
    }
  }, [id, refresh]);

  const cancelSignIn = useCallback(() => {
    void cancelAgentSignIn(id).catch(() => undefined);
    setSignIn({ phase: "idle" });
  }, [id]);

  return { status: current, checking, refresh, signIn, startSignIn, cancelSignIn, install, startInstall, cancelInstall, uninstall };
}
