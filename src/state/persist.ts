import { useSyncExternalStore } from "react";
import { texts } from "@/i18n";
import { STORAGE_KEY } from "./reducer";
import { isActive } from "./runMachine";
import { clearLoadDamage, loadDamage, onStoreChange, store } from "./storeRef";
import type { AppState, ChatMessage, Run, RunMessage } from "./types";

const t = texts({
  en: {
    damaged: "OpenDoo couldn't save your changes. What was already saved was kept.",
    trimmed: "The history got too big to save in full: the oldest conversations won't show up when the app opens again.",
    failed: "OpenDoo couldn't save your changes on this computer.",
    full: "There's no space left to save your changes. Clearing the history in History frees up space.",
    cut: "[cut to fit in storage]",
  },
  "pt-BR": {
    damaged: "O OpenDoo não conseguiu guardar as suas mudanças. O que já estava salvo foi mantido.",
    trimmed: "O histórico ficou grande demais para guardar inteiro: as conversas mais antigas não vão aparecer quando o app abrir de novo.",
    failed: "O OpenDoo não conseguiu guardar as suas mudanças neste computador.",
    full: "Não sobrou espaço para guardar as suas mudanças. Apagar o histórico em Histórico libera espaço.",
    cut: "[cortado para caber no armazenamento]",
  },
  es: {
    damaged: "OpenDoo no pudo guardar tus cambios. Lo que ya estaba guardado se mantuvo.",
    trimmed: "El historial creció demasiado para guardarlo completo: las conversaciones más antiguas no van a aparecer cuando la app se abra de nuevo.",
    failed: "OpenDoo no pudo guardar tus cambios en esta computadora.",
    full: "No queda espacio para guardar tus cambios. Borrar el historial en Historial libera espacio.",
    cut: "[recortado para caber en el almacenamiento]",
  },
});

type Warning = "damaged" | "trimmed" | "failed" | "full";

/** Onde fica uma cópia do salvo que não deu para ler inteiro, antes de o app gravar por cima dele. */
const BACKUP_KEY = `${STORAGE_KEY}:copia-de-seguranca`;

/** Sem conversa em andamento, grava logo. Durante o streaming o estado muda a cada 60 ms: grava a cada 3 s. */
const IDLE_MS = 500;
const ACTIVE_MS = 3000;

/**
 * Grava o estado no localStorage quando ele muda, sem depender de renderização. O primeiro estado é o que acabou de
 * ser lido, então só é gravado depois da primeira mudança: um salvo que não deu para ler inteiro nunca é trocado pelo
 * estado inicial sem antes virar cópia de segurança.
 */
export function startPersisting() {
  const { get } = store();
  let saved = get();
  let timer: number | null = null;
  let due = 0;

  const flush = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    const state = get();
    if (state !== saved && write(state)) saved = state;
  };

  const schedule = (state: AppState) => {
    const delay = state.runs.some(r => isActive(r.status)) ? ACTIVE_MS : IDLE_MS;
    const at = Date.now() + delay;
    // Um aviso que já vai sair antes fica; um mais demorado (a conversa terminou) é trocado por um mais cedo.
    if (timer !== null && due <= at) return;
    if (timer !== null) window.clearTimeout(timer);
    due = at;
    timer = window.setTimeout(flush, delay);
  };

  const unsubscribe = onStoreChange(schedule);
  window.addEventListener("beforeunload", flush);
  return () => {
    unsubscribe();
    window.removeEventListener("beforeunload", flush);
    flush();
  };
}

let lastText: string | null = null;

/**
 * Do mais completo ao mais enxuto. Cada nível corta mais: resultados grandes das conversas antigas, depois de todas
 * as que terminaram, depois as conversas mais antigas inteiras. Só os níveis que tiram conversas avisam a pessoa.
 */
const levels: { prune: Prune; keepRuns: number }[] = [
  { prune: { recent: 10, limit: 20_000 }, keepRuns: Infinity },
  { prune: { recent: 0, limit: 2_000 }, keepRuns: Infinity },
  { prune: { recent: 0, limit: 2_000 }, keepRuns: 20 },
  { prune: { recent: 0, limit: 2_000 }, keepRuns: 10 },
  { prune: { recent: 0, limit: 2_000 }, keepRuns: 0 },
];

/** Grava; se a cota estourar, tenta de novo com menos. Devolve se gravou. */
function write(state: AppState): boolean {
  const damage = loadDamage();
  if (damage) {
    if (damage.raw === null || !backup(damage.raw)) {
      setWarning("damaged");
      return false;
    }
    clearLoadDamage();
  }
  for (const [i, level] of levels.entries()) {
    const text = JSON.stringify(compact(state, level.prune, level.keepRuns));
    if (text === lastText) return true;
    try {
      localStorage.setItem(STORAGE_KEY, text);
      lastText = text;
      setWarning(level.keepRuns < state.runs.length ? "trimmed" : null);
      if (i > 0) console.warn(`Estado gravado com cortes (nível ${i}).`);
      return true;
    } catch (error) {
      if (!isQuota(error)) {
        setWarning("failed");
        return false;
      }
    }
  }
  setWarning("full");
  return false;
}

function backup(raw: string): boolean {
  try {
    localStorage.setItem(BACKUP_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

const isQuota = (error: unknown) => error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.code === 22);

type Prune = { recent: number; limit: number };

/** As conversas em andamento e as `recent` mais novas ficam inteiras; nas outras, textos maiores que `limit` são cortados. */
function compact(state: AppState, prune: Prune, keepRuns: number): AppState {
  const kept = keepRuns >= state.runs.length ? state.runs : state.runs.filter((r, i) => i < keepRuns || isActive(r.status));
  return { ...state, runs: kept.map((run, i) => (i < prune.recent || isActive(run.status) ? run : pruneRun(run, prune.limit))) };
}

/** As conversas não mudam depois de terminar: cortar cada uma uma vez só por tamanho de corte poupa trabalho a cada gravação. */
const pruned = new Map<number, WeakMap<Run, Run>>();

function pruneRun(run: Run, limit: number): Run {
  let cache = pruned.get(limit);
  if (!cache) pruned.set(limit, (cache = new WeakMap()));
  const hit = cache.get(run);
  if (hit) return hit;
  const messages = run.messages.map(m => pruneMessage(m, limit));
  const next: Run = run.engine === "agent" ? { ...run, messages } : { ...run, messages, history: run.history.map(h => pruneHistory(h, limit)) };
  cache.set(run, next);
  return next;
}

function pruneMessage(message: RunMessage, limit: number): RunMessage {
  if (message.kind !== "step" || !message.tool || message.tool.result === undefined) return message;
  const text = typeof message.tool.result === "string" ? message.tool.result : JSON.stringify(message.tool.result);
  if (!text || text.length <= limit) return message;
  return { ...message, tool: { ...message.tool, result: cut(text, limit) } };
}

function pruneHistory(message: ChatMessage, limit: number): ChatMessage {
  if (message.role !== "tool" || message.content.length <= limit) return message;
  return { ...message, content: cut(message.content, limit) };
}

const cut = (text: string, limit: number) => `${text.slice(0, limit)}\n${t().cut}`;

/** Um aviso quando o app não consegue guardar tudo, para a barra lateral mostrar. Vira texto só na hora de mostrar. */
let warning: Warning | null = null;
const warningListeners = new Set<() => void>();

function setWarning(next: Warning | null) {
  if (next === warning) return;
  warning = next;
  for (const listener of warningListeners) listener();
}

function onWarning(listener: () => void) {
  warningListeners.add(listener);
  return () => {
    warningListeners.delete(listener);
  };
}

export function useStorageWarning(): string | null {
  const current = useSyncExternalStore(onWarning, () => warning);
  return current && t()[current];
}
