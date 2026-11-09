import type { ExecMode } from "@/data/connections";
import { localRuntimes } from "@/data/local";
import type { Tone } from "@/data/types";
import { isReady, patchLocal } from "./connection";
import { closeOpenMessages, patchMessage, type MessageEvent } from "./messageMachine";
import { canResume, isActive, nextStatus, sealHistory, type RunEvent } from "./runMachine";
import type { AppState, ApprovalMessage, Connection, CustomCategory, InputMessage, LocalConfig, Run, RunMessage, RunWait, Settings, SimEvent } from "./types";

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
  /** Abre um pedido à pessoa numa execução ao vivo: a mensagem entra e a execução passa a esperar, de uma vez. */
  | { type: "ask"; runId: string; message: ApprovalMessage | InputMessage }
  | { type: "resolveApproval"; runId: string; approved: boolean }
  /** Responde o pedido aberto. `extra` entra antes do resto do roteiro (o resultado de uma conferência de senha). */
  | { type: "resolveInput"; runId: string; cancelled?: boolean; shown?: string; outcome?: { tone: Tone; text: string }; extra?: SimEvent[] }
  | { type: "cancelRun"; runId: string }
  | { type: "followUp"; runId: string; message: RunMessage; queue: SimEvent[] }
  | { type: "runAppend"; runId: string; message: RunMessage }
  | { type: "runMessage"; runId: string; messageId: string; event: MessageEvent }
  /** `ask` e `answer` não entram aqui: precisam da mensagem e da resposta, e têm ações próprias. */
  | { type: "runEvent"; runId: string; event: Exclude<RunEvent, "ask" | "answer"> }
  | { type: "runPatch"; runId: string; patch: Partial<Pick<Run, "stats" | "history" | "costNote">> }
  | { type: "mcpInstalled"; id: string }
  | { type: "updateLocal"; local: Partial<LocalConfig> }
  | { type: "removeMcp"; id: string }
  | { type: "clearHistory" }
  | { type: "updateSettings"; settings: Partial<Settings> }
  /** Muda os dados de um jeito de rodar, sem trocar o modo ativo. */
  | { type: "updateConnection"; connection: ConnectionPatch }
  /** Passa a usar um jeito de rodar, se ele estiver pronto depois de aplicar `connection`. */
  | { type: "activateMode"; mode: ExecMode; connection?: ConnectionPatch }
  /** Esquece a conta ou a chave de um jeito de rodar. Se ele era o ativo, volta para o agente do Doable. */
  | { type: "disconnectMode"; mode: "chatgpt" | "openrouter" | "byok" }
  | { type: "consume"; consumption: Consumption }
  | { type: "reset" };

export type ConnectionPatch = Partial<Omit<Connection, "mode" | "local">>;

function updateRun(state: AppState, runId: string, change: (run: Run) => Run): AppState {
  return { ...state, runs: state.runs.map(run => (run.id === runId ? change(run) : run)) };
}

/** Aplica um evento do ciclo de vida. Fora da tabela de `runMachine.ts`, nada muda. */
function applyEvent(run: Run, event: Exclude<RunEvent, "ask" | "answer">): Run {
  const status = nextStatus(run.status, event);
  if (!status) return run;
  switch (event) {
    case "cancel":
    case "interrupt":
      return { ...run, status, queue: [], wait: undefined, messages: closeOpenMessages(run.messages), history: run.history && sealHistory(run.history) };
    case "fail":
      return { ...run, status, queue: [], wait: undefined, messages: closeOpenMessages(run.messages, "error"), history: run.history && sealHistory(run.history) };
    case "finish":
      return { ...run, status, queue: [], wait: undefined, messages: closeOpenMessages(run.messages) };
    case "resume":
      return { ...run, status };
  }
}

/** A mensagem do pedido e a espera entram juntas: não existe pedido aberto sem execução esperando, nem o contrário. */
function ask(run: Run, message: ApprovalMessage | InputMessage, wait: RunWait): Run {
  const status = nextStatus(run.status, "ask");
  if (!status) return run;
  return { ...run, status, wait, messages: [...run.messages, message] };
}

/** Fecha o pedido aberto e segue. No roteiro simulado, `branch` é o caminho escolhido pela resposta. */
function answered(run: Run, wait: RunWait, event: MessageEvent, branch: SimEvent[] = []): Run {
  const status = nextStatus(run.status, "answer");
  if (!status) return run;
  return settle({ ...run, status, wait: undefined, messages: patchMessage(run.messages, wait.messageId, event), queue: [...branch, ...run.queue] });
}

/** Um roteiro simulado sem mais nada na fila acabou. Ao vivo a fila é sempre vazia, e quem encerra é o runner. */
function settle(run: Run): Run {
  return run.engine === "sim" && run.status === "running" && run.queue.length === 0 ? applyEvent(run, "finish") : run;
}

function advance(state: AppState, runId: string): AppState {
  const run = state.runs.find(r => r.id === runId);
  if (!run || run.engine !== "sim" || run.status !== "running") return state;
  const [event, ...rest] = run.queue;
  if (!event) return updateRun(state, runId, settle);

  let next = state;
  let updated: Run = { ...run, queue: rest };
  switch (event.type) {
    case "message":
      updated.messages = [...run.messages, event.message];
      break;
    case "stepDone":
      updated.messages = patchMessage(run.messages, event.stepId, { type: "stepDone" });
      break;
    case "mcpInstalled":
      if (!state.installedMcps.includes(event.mcpId)) next = { ...state, installedMcps: [...state.installedMcps, event.mcpId] };
      break;
    case "approval":
      updated = ask(updated, event.message, { kind: "approval", messageId: event.message.id, branches: { onApprove: event.onApprove, onDeny: event.onDeny } });
      break;
    case "input":
      updated = ask(updated, event.message, { kind: "input", messageId: event.message.id, branches: { onSubmit: event.onSubmit, onCancel: event.onCancel } });
      break;
    case "finish":
      updated = applyEvent(updated, "finish");
      break;
  }
  return updateRun(next, runId, () => settle(updated));
}

function activate(state: AppState, mode: ExecMode, patch: ConnectionPatch = {}): AppState {
  const connection = { ...state.connection, ...patch };
  if (!isReady(connection, mode)) return { ...state, connection };
  // A primeira ativação também encerra as boas-vindas. Fica separado de `mode` para desconectar não voltar ao começo.
  return { ...state, onboarded: true, connection: { ...connection, mode } };
}

function disconnect(c: Connection, mode: "chatgpt" | "openrouter" | "byok"): Connection {
  const next = { ...c, mode: c.mode === mode ? ("doable" as const) : c.mode };
  switch (mode) {
    case "chatgpt":
      return { ...next, chatgpt: { ...c.chatgpt, connected: false, usedPercent: 0 } };
    case "openrouter":
      return { ...next, openrouter: { ...c.openrouter, connected: false } };
    case "byok":
      return { ...next, byok: null };
  }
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
    case "ask":
      return updateRun(state, action.runId, run => ask(run, action.message, { kind: action.message.kind, messageId: action.message.id }));
    // Cada resposta só vale para o tipo de pedido que está aberto: responder um texto não destrava uma confirmação.
    case "resolveApproval":
      return updateRun(state, action.runId, run => {
        const wait = run.wait;
        if (wait?.kind !== "approval") return run;
        return answered(run, wait, { type: "approvalAnswered", approved: action.approved }, action.approved ? wait.branches?.onApprove : wait.branches?.onDeny);
      });
    case "resolveInput":
      return updateRun(state, action.runId, run => {
        const wait = run.wait;
        if (wait?.kind !== "input") return run;
        if (action.cancelled) return answered(run, wait, { type: "inputCancelled" }, wait.branches?.onCancel);
        return answered(run, wait, { type: "inputAnswered", shown: action.shown, outcome: action.outcome }, [...(action.extra ?? []), ...(wait.branches?.onSubmit ?? [])]);
      });
    case "cancelRun":
      return updateRun(state, action.runId, run => applyEvent(run, "cancel"));
    case "runEvent":
      return updateRun(state, action.runId, run => applyEvent(run, action.event));
    case "followUp":
      return updateRun(state, action.runId, run =>
        run.engine === "sim" && canResume(run.status)
          ? settle({ ...applyEvent(run, "resume"), messages: [...run.messages, action.message], queue: [...run.queue, ...action.queue] })
          : run,
      );
    case "runAppend":
      return updateRun(state, action.runId, run => ({ ...run, messages: [...run.messages, action.message] }));
    case "runMessage":
      return updateRun(state, action.runId, run => ({ ...run, messages: patchMessage(run.messages, action.messageId, action.event) }));
    case "runPatch":
      return updateRun(state, action.runId, run => ({ ...run, ...action.patch }));
    case "mcpInstalled":
      return state.installedMcps.includes(action.id) ? state : { ...state, installedMcps: [...state.installedMcps, action.id] };
    case "updateLocal":
      return { ...state, connection: { ...state.connection, local: patchLocal(state.connection.local, action.local) } };
    case "removeMcp":
      return { ...state, installedMcps: state.installedMcps.filter(id => id !== action.id) };
    case "clearHistory":
      return { ...state, runs: state.runs.filter(r => isActive(r.status)) };
    case "updateSettings":
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case "updateConnection":
      return { ...state, connection: { ...state.connection, ...action.connection } };
    case "activateMode":
      return activate(state, action.mode, action.connection);
    case "disconnectMode":
      return { ...state, connection: disconnect(state.connection, action.mode) };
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
      runs: (saved.runs ?? []).map(run => applyEvent(migrateRun(run), "interrupt")),
    };
  } catch {
    return initialState;
  }
}

/** Execuções salvas por versões antigas não tinham `engine` e guardavam os ramos da espera em `pending`. */
function migrateRun(saved: Run & { pending?: unknown }): Run {
  const { pending: _pending, ...run } = saved;
  return { ...run, engine: run.engine ?? "sim", queue: run.queue ?? [], wait: undefined };
}

function migrateLocal(saved: Partial<LocalConfig> | undefined): LocalConfig {
  const local = { ...initialLocal, ...saved };
  const runtime = localRuntimes.find(r => r.id === local.runtime);
  if (!runtime) return initialLocal;
  return patchLocal({ ...local, baseUrl: local.baseUrl || runtime.defaultUrl }, {});
}
