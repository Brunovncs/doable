import type { InputField, Tone } from "@/data/types";
import { texts } from "@/i18n";
import { uid } from "@/lib/uid";
import type { MessageEvent } from "@/state/messageMachine";
import type { RunPatch } from "@/state/reducer";
import { isActive } from "@/state/runMachine";
import { onStoreChange, store } from "@/state/storeRef";
import type { ApprovalMessage, ApprovalScope, RunMessage, RunStats, RunTrust } from "@/state/types";
import { cancelAgentRun, cancelChat } from "./bridge";

const t = texts({
  en: { stopped: "All right, I stopped here. Whenever you want, just run it again." },
  "pt-BR": { stopped: "Tudo bem, parei por aqui. Quando quiser, é só rodar de novo." },
  es: { stopped: "Está bien, me detuve aquí. Cuando quieras, solo vuelve a ejecutarla." },
});

/**
 * O que os dois motores ao vivo (a IA local em runner.ts e o agente instalado em agentRunner.ts) dividem: o controle
 * de cada loop, os pedidos à pessoa e o jeito de gravar e encerrar a execução.
 */

/** O que a caixa de pedido devolve. A senha em si nunca chega aqui: só a contagem da conferência. */
export interface InputAnswer {
  shown: string;
  outcome?: { tone: Tone; text: string };
  count?: number;
  error?: string;
}

/** A promessa que o loop espera enquanto a pessoa responde. É o lado do runner de `Run.wait`, que fica no store. */
type Wait = { kind: "approval"; resolve: (approved: boolean) => void } | { kind: "input"; resolve: (answer: InputAnswer | null) => void };

/**
 * Cada vez que o loop começa (ou recomeça numa mensagem de acompanhamento) ganha um controle novo, que só tem dois
 * estados: vivo ou abortado, sem volta. Começar de novo aborta o anterior, então um loop cancelado nunca "volta à
 * vida" quando a pessoa manda outra mensagem. O controle fica no mapa até o seu loop terminar de desmontar.
 */
export interface Control {
  runId: string;
  aborted: boolean;
  wait: Wait | null;
}

const controls = new Map<string, Control>();

export function begin(runId: string): Control {
  const previous = controls.get(runId);
  if (previous) abort(previous);
  const control: Control = { runId, aborted: false, wait: null };
  controls.set(runId, control);
  return control;
}

/** Uma espera aberta termina como "não": a confirmação não foi dada, o pedido não foi preenchido. */
function abort(control: Control) {
  control.aborted = true;
  const wait = control.wait;
  control.wait = null;
  if (wait?.kind === "approval") wait.resolve(false);
  else wait?.resolve(null);
}

export const alive = (control: Control) => !control.aborted;

/** O loop ainda é o dono da execução (não foi substituído por outro). */
const owns = (control: Control) => controls.get(control.runId) === control;

export const runOf = (id: string) => store().get().runs.find(r => r.id === id);

/**
 * O store manda: quando a execução deixa de estar ativa por qualquer caminho (cancelada, histórico limpo,
 * app recomeçado do zero), o loop dela é abortado na mesma hora e o pedido em andamento é cortado.
 */
onStoreChange(state => {
  for (const control of controls.values()) {
    if (control.aborted) continue;
    const run = state.runs.find(r => r.id === control.runId);
    if (run && isActive(run.status)) continue;
    abort(control);
    cancelChat(control.runId).catch(() => undefined);
    cancelAgentRun(control.runId).catch(() => undefined);
  }
});

// ---------- Gravar e encerrar ----------

/** As estatísticas do loop, somadas às de antes numa mensagem de acompanhamento. `snapshot` inclui o tempo até agora. */
export function trackStats(previous: RunStats | undefined, model: string): { stats: RunStats; snapshot: () => RunStats } {
  const stats: RunStats = previous
    ? { ...previous }
    : { model, turns: 0, promptTokens: 0, completionTokens: 0, reasoningTokens: 0, modelMs: 0, generationMs: 0, elapsedMs: 0 };
  const before = stats.elapsedMs;
  const started = performance.now();
  return { stats, snapshot: () => ({ ...stats, elapsedMs: before + Math.round(performance.now() - started) }) };
}

/** Um loop substituído por outro não grava mais nada; um cancelado ainda grava até onde chegou. */
export function save(control: Control, patch: RunPatch) {
  if (owns(control)) store().dispatch({ type: "runPatch", runId: control.runId, patch });
}

/** O loop terminou: solta o controle e aplica o evento final. Abortado no meio, quem abortou já decidiu o estado. */
export function end(control: Control, event: "finish" | "fail") {
  if (owns(control)) controls.delete(control.runId);
  if (alive(control)) store().dispatch({ type: "runEvent", runId: control.runId, event });
}

// ---------- Mensagens ----------

export const append = (runId: string, message: RunMessage) => store().dispatch({ type: "runAppend", runId, message });
export const update = (runId: string, messageId: string, event: MessageEvent) => store().dispatch({ type: "runMessage", runId, messageId, event });

// ---------- Pedidos à pessoa ----------

/** Tira a espera aberta do loop, se for do tipo respondido. Sem loop nenhum, a execução ficou órfã e é encerrada. */
function takeWait<K extends Wait["kind"]>(runId: string, kind: K): Extract<Wait, { kind: K }> | null {
  const control = controls.get(runId);
  if (!control) {
    store().dispatch({ type: "runEvent", runId, event: "interrupt" });
    return null;
  }
  const wait = control.wait;
  if (wait?.kind !== kind) return null;
  control.wait = null;
  return wait as Extract<Wait, { kind: K }>;
}

/**
 * A resposta a um cartão. `remember` guarda a liberação na execução (as mensagens seguintes herdam), mas só a que o
 * próprio cartão ofereceu: "all" se ele tinha "Permitir tudo", "same" com a chave dos pedidos iguais dele.
 */
export function answerApproval(runId: string, approved: boolean, remember?: "all" | "same") {
  const pending = pendingApproval(runId);
  const wait = takeWait(runId, "approval");
  if (!wait) return;
  if (approved && remember === "all" && pending?.allowAll) trust(runId, { all: true });
  if (approved && remember === "same" && pending?.same) trust(runId, { same: [pending.same.key] });
  store().dispatch({ type: "resolveApproval", runId, approved });
  wait.resolve(approved);
}

function pendingApproval(runId: string): ApprovalMessage | undefined {
  const run = runOf(runId);
  if (run?.wait?.kind !== "approval") return undefined;
  const id = run.wait.messageId;
  return run.messages.find((m): m is ApprovalMessage => m.kind === "approval" && m.id === id);
}

export const trust = (runId: string, added: RunTrust) => store().dispatch({ type: "trustRun", runId, trust: added });

/** O que a pessoa já liberou nesta conversa. */
export const trustOf = (runId: string): RunTrust => runOf(runId)?.trust ?? {};

export function answerInput(runId: string, answer: InputAnswer | null) {
  const wait = takeWait(runId, "input");
  if (!wait) return;
  store().dispatch({ type: "resolveInput", runId, cancelled: !answer, shown: answer?.shown, outcome: answer?.outcome });
  wait.resolve(answer);
}

export interface ApprovalExtra {
  items?: { label: string; meta?: string }[];
  allowAll?: boolean;
  same?: ApprovalScope;
}

/**
 * Abre um cartão de confirmação. Passa sem cartão só o que a pessoa já liberou para pedidos como este: "Permitir
 * tudo" vale para os cartões que ofereciam a opção, e os pedidos iguais, só para a mesma chave.
 */
export function askApproval(control: Control, title: string, detail: string, extra: ApprovalExtra = {}): Promise<boolean> {
  if (!alive(control)) return Promise.resolve(false);
  const trusted = trustOf(control.runId);
  if ((extra.allowAll && trusted.all) || (extra.same && trusted.same?.includes(extra.same.key))) return Promise.resolve(true);
  return new Promise(resolve => {
    control.wait = { kind: "approval", resolve };
    store().dispatch({ type: "ask", runId: control.runId, message: { id: uid("approval"), kind: "approval", title, detail, status: "pending", ...extra } });
  });
}

export function askInput(control: Control, field: InputField): Promise<InputAnswer | null> {
  if (!alive(control)) return Promise.resolve(null);
  return new Promise(resolve => {
    control.wait = { kind: "input", resolve };
    store().dispatch({ type: "ask", runId: control.runId, message: { id: uid("input"), kind: "input", field, status: "pending" } });
  });
}

/** Maior texto da caixa de pedido que entra no prompt. */
const MAX_INPUT_TEXT = 4_000;

/** Pede um texto (um link, uma mensagem suspeita). Sem resposta, avisa na conversa e devolve `null`: a ação para ali. */
export async function askText(control: Control, field: InputField): Promise<string | null> {
  const answer = await askInput(control, field);
  if (!alive(control)) return null;
  const text = answer?.shown.trim().slice(0, MAX_INPUT_TEXT);
  if (text) return text;
  append(control.runId, { id: uid("agent"), kind: "agent", text: t().stopped });
  return null;
}
