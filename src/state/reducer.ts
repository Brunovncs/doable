import { localRuntimes } from "@/data/local";
import { canResume, closeOpenMessages, nextStatus, sealHistory, type RunEvent } from "./runMachine";
import type { Tone } from "@/data/types";
import type { AppState, Connection, CustomCategory, LocalConfig, Run, RunMessage, Settings, SimEvent } from "./types";

export const STORAGE_KEY = "doable:v2";

export const initialLocal: LocalConfig = {
  runtime: "lmstudio",
  baseUrl: "http://127.0.0.1:1234",
  detected: false,
  model: null,
  modelName: null,
  reasoning: false,
  showReasoning: true,
  temperature: 0.6,
  contextLength: 16384,
  maxTurns: 10,
  toolCheck: null,
};

export const initialState: AppState = {
  installed: {
    "analisar-pc": { enabled: true },
    "liberar-espaco": { enabled: true },
    "diagnosticar-internet": { enabled: true },
    golpe: { enabled: true },
    "analisar-planilha": { enabled: true },
    duplicados: { enabled: true },
    "senha-vazada": { enabled: false },
  },
  favorites: ["analisar-pc", "golpe", "diagnosticar-internet", "liberar-espaco"],
  customCategories: [{ id: "cat-familia", name: "PC da minha mãe", actionIds: ["analisar-pc", "golpe"] }],
  installedMcps: ["scam-shield"],
  runs: [],
  onboarded: false,
  settings: { name: "", theme: "light", accent: "violet", checkUpdates: true },
  connection: {
    mode: null,
    plan: "free",
    billing: "yearly",
    runsUsed: 12,
    chatgpt: { connected: false, plan: "Plus", capPercent: 25, usedPercent: 0 },
    openrouter: { connected: false, balance: 5, monthlyCap: 5, spent: 0 },
    byok: null,
    external: { agent: "claude-code", detected: false },
    local: initialLocal,
  },
};

export type Consumption =
  | { kind: "runs"; amount: number }
  | { kind: "chatgpt"; percent: number }
  | { kind: "openrouter"; usd: number }
  | { kind: "byok"; usd: number }
  | { kind: "none" };

export type StoreAction =
  | { type: "install"; ids: string[] }
  | { type: "uninstall"; id: string }
  | { type: "setEnabled"; id: string; enabled: boolean }
  | { type: "toggleFavorite"; id: string }
  | { type: "reorderFavorites"; ids: string[] }
  | { type: "addCategory"; category: CustomCategory }
  | { type: "removeCategory"; id: string }
  | { type: "toggleInCategory"; categoryId: string; actionId: string }
  | { type: "startRun"; run: Run }
  | { type: "advance"; runId: string }
  | { type: "resolveApproval"; runId: string; approved: boolean }
  /** Responde o pedido aberto. `extra` entra antes do resto do roteiro (o resultado de uma conferência de senha). */
  | { type: "resolveInput"; runId: string; cancelled?: boolean; shown?: string; outcome?: { tone: Tone; text: string }; extra?: SimEvent[] }
  | { type: "cancelRun"; runId: string }
  | { type: "followUp"; runId: string; message: RunMessage; queue: SimEvent[] }
  | { type: "runAppend"; runId: string; message: RunMessage }
  | { type: "runPatchMessage"; runId: string; messageId: string; patch: Partial<Record<string, unknown>> }
  | { type: "runEvent"; runId: string; event: RunEvent }
  | { type: "runPatch"; runId: string; patch: Partial<Pick<Run, "stats" | "history" | "costNote">> }
  | { type: "mcpInstalled"; id: string }
  | { type: "updateLocal"; local: Partial<LocalConfig> }
  | { type: "removeMcp"; id: string }
  | { type: "clearHistory" }
  | { type: "updateSettings"; settings: Partial<Settings> }
  | { type: "updateConnection"; connection: Partial<Connection> }
  | { type: "consume"; consumption: Consumption }
  | { type: "reset" };

function updateRun(state: AppState, runId: string, change: (run: Run) => Run): AppState {
  return { ...state, runs: state.runs.map(run => (run.id === runId ? change(run) : run)) };
}

/** Aplica um evento do ciclo de vida. Fora da tabela de `runMachine.ts`, nada muda. */
function applyEvent(run: Run, event: RunEvent): Run {
  const status = nextStatus(run.status, event);
  if (!status) return run;
  switch (event) {
    case "cancel":
    case "interrupt":
      return { ...run, status, queue: [], pending: undefined, messages: closeOpenMessages(run.messages), history: run.history && sealHistory(run.history) };
    case "fail":
      return { ...run, status, queue: [], pending: undefined, messages: closeOpenMessages(run.messages, "error"), history: run.history && sealHistory(run.history) };
    case "finish":
      return { ...run, status, queue: [], pending: undefined, messages: closeOpenMessages(run.messages) };
    default:
      return { ...run, status };
  }
}

function advance(state: AppState, runId: string): AppState {
  const run = state.runs.find(r => r.id === runId);
  if (!run || run.status !== "running") return state;
  const [event, ...rest] = run.queue;
  if (!event) return updateRun(state, runId, r => applyEvent(r, "finish"));

  let next = state;
  let updated: Run = { ...run, queue: rest };
  switch (event.type) {
    case "message":
      updated.messages = [...run.messages, event.message];
      break;
    case "stepDone":
      updated.messages = run.messages.map(m => (m.id === event.stepId && m.kind === "step" ? { ...m, status: "done" } : m));
      break;
    case "mcpInstalled":
      if (!state.installedMcps.includes(event.mcpId)) next = { ...state, installedMcps: [...state.installedMcps, event.mcpId] };
      break;
    case "approval":
      updated = { ...applyEvent(updated, "askApproval"), messages: [...run.messages, event.message], pending: { onApprove: event.onApprove, onDeny: event.onDeny } };
      break;
    case "input":
      updated = { ...applyEvent(updated, "askApproval"), messages: [...run.messages, event.message], pending: { onApprove: event.onSubmit, onDeny: event.onCancel } };
      break;
    case "finish":
      updated = applyEvent(updated, "finish");
      break;
  }
  if (updated.status === "running" && updated.queue.length === 0) updated = applyEvent(updated, "finish");
  return updateRun(next, runId, () => updated);
}

function consume(c: Connection, x: Consumption): Connection {
  switch (x.kind) {
    case "runs":
      return { ...c, runsUsed: c.runsUsed + x.amount };
    case "chatgpt":
      return { ...c, chatgpt: { ...c.chatgpt, usedPercent: Math.round((c.chatgpt.usedPercent + x.percent) * 10) / 10 } };
    case "openrouter":
      return { ...c, openrouter: { ...c.openrouter, spent: c.openrouter.spent + x.usd, balance: Math.max(0, c.openrouter.balance - x.usd) } };
    case "byok":
      return c.byok ? { ...c, byok: { ...c.byok, spent: c.byok.spent + x.usd } } : c;
    case "none":
      return c;
  }
}

export function reducer(state: AppState, action: StoreAction): AppState {
  switch (action.type) {
    case "install": {
      const installed = { ...state.installed };
      for (const id of action.ids) installed[id] = installed[id] ?? { enabled: true };
      return { ...state, installed };
    }
    case "uninstall": {
      const { [action.id]: _removed, ...installed } = state.installed;
      return {
        ...state,
        installed,
        favorites: state.favorites.filter(id => id !== action.id),
        customCategories: state.customCategories.map(c => ({ ...c, actionIds: c.actionIds.filter(id => id !== action.id) })),
      };
    }
    case "setEnabled":
      return state.installed[action.id] ? { ...state, installed: { ...state.installed, [action.id]: { enabled: action.enabled } } } : state;
    case "toggleFavorite":
      return {
        ...state,
        favorites: state.favorites.includes(action.id) ? state.favorites.filter(id => id !== action.id) : [...state.favorites, action.id],
      };
    case "reorderFavorites":
      return { ...state, favorites: action.ids };
    case "addCategory":
      return { ...state, customCategories: [...state.customCategories, action.category] };
    case "removeCategory":
      return { ...state, customCategories: state.customCategories.filter(c => c.id !== action.id) };
    case "toggleInCategory":
      return {
        ...state,
        customCategories: state.customCategories.map(c =>
          c.id !== action.categoryId
            ? c
            : { ...c, actionIds: c.actionIds.includes(action.actionId) ? c.actionIds.filter(id => id !== action.actionId) : [...c.actionIds, action.actionId] },
        ),
      };
    case "startRun":
      return { ...state, runs: [action.run, ...state.runs].slice(0, 50) };
    case "advance":
      return advance(state, action.runId);
    case "resolveApproval":
      return updateRun(state, action.runId, run => {
        const resumed = applyEvent(run, "resolveApproval");
        if (resumed === run) return run;
        const messages = run.messages.map(m => (m.kind === "approval" && m.status === "pending" ? { ...m, status: action.approved ? ("approved" as const) : ("denied" as const) } : m));
        // A execução ao vivo recebe a resposta pelo runner; a simulada segue pelo ramo guardado.
        if (run.engine === "local" || !run.pending) return { ...resumed, messages };
        const branch = action.approved ? run.pending.onApprove : run.pending.onDeny;
        return { ...resumed, messages, pending: undefined, queue: [...branch, ...run.queue] };
      });
    case "resolveInput":
      return updateRun(state, action.runId, run => {
        const resumed = applyEvent(run, "resolveApproval");
        if (resumed === run) return run;
        const messages = run.messages.map(m =>
          m.kind === "input" && m.status === "pending" ? { ...m, status: action.cancelled ? ("cancelled" as const) : ("done" as const), shown: action.shown, outcome: action.outcome } : m,
        );
        if (run.engine === "local" || !run.pending) return { ...resumed, messages };
        const branch = action.cancelled ? run.pending.onDeny : [...(action.extra ?? []), ...run.pending.onApprove];
        return { ...resumed, messages, pending: undefined, queue: [...branch, ...run.queue] };
      });
    case "cancelRun":
      return updateRun(state, action.runId, run => applyEvent(run, "cancel"));
    case "runEvent":
      return updateRun(state, action.runId, run => applyEvent(run, action.event));
    case "followUp":
      return updateRun(state, action.runId, run =>
        canResume(run.status) ? { ...applyEvent(run, "resume"), messages: [...run.messages, action.message], queue: [...run.queue, ...action.queue] } : run,
      );
    case "runAppend":
      return updateRun(state, action.runId, run => ({ ...run, messages: [...run.messages, action.message] }));
    case "runPatchMessage":
      return updateRun(state, action.runId, run => ({
        ...run,
        messages: run.messages.map(m => (m.id === action.messageId ? ({ ...m, ...action.patch } as RunMessage) : m)),
      }));
    case "runPatch":
      return updateRun(state, action.runId, run => ({ ...run, ...action.patch }));
    case "mcpInstalled":
      return state.installedMcps.includes(action.id) ? state : { ...state, installedMcps: [...state.installedMcps, action.id] };
    case "updateLocal":
      return { ...state, connection: { ...state.connection, local: { ...state.connection.local, ...action.local } } };
    case "removeMcp":
      return { ...state, installedMcps: state.installedMcps.filter(id => id !== action.id) };
    case "clearHistory":
      return { ...state, runs: state.runs.filter(r => r.status === "running" || r.status === "waiting") };
    case "updateSettings":
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case "updateConnection":
      return { ...state, onboarded: state.onboarded || Boolean(action.connection.mode), connection: { ...state.connection, ...action.connection } };
    case "consume":
      return { ...state, connection: consume(state.connection, action.consumption) };
    case "reset":
      return { ...initialState, settings: { ...initialState.settings, theme: state.settings.theme } };
  }
}

export function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState;
    const saved = JSON.parse(raw) as AppState;
    return {
      ...initialState,
      ...saved,
      settings: { ...initialState.settings, ...saved.settings },
      onboarded: saved.onboarded ?? Boolean(saved.connection?.mode),
      connection: { ...initialState.connection, ...saved.connection, local: migrateLocal(saved.connection?.local) },
      // O app fechou no meio: as execuções vivas viram "interrompidas" e tudo o que estava aberto é fechado.
      runs: (saved.runs ?? []).map(run => applyEvent(run, "interrupt")),
    };
  } catch {
    return initialState;
  }
}

function migrateLocal(saved: Partial<LocalConfig> | undefined): LocalConfig {
  const local = { ...initialLocal, ...saved };
  const runtime = localRuntimes.find(r => r.id === local.runtime);
  if (!runtime) return initialLocal;
  return { ...local, baseUrl: local.baseUrl || runtime.defaultUrl };
}
