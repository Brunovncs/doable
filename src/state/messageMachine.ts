import type { Tone } from "@/data/types";
import type { RunMessage, StepStatus, ToolTrace } from "./types";

/**
 * O ciclo de vida de cada mensagem da conversa que tem um. Só uma mensagem aberta muda, e só para a frente:
 *
 *   step      running --stepDone--> done        running --stepFailed--> error   running --close--> (conforme o fim)
 *   thinking  running --thinkingText--> running  running --thinkingDone--> done
 *   agent     streaming --agentText--> streaming  streaming --agentDone--> parado
 *   approval  pending --approvalAnswered--> approved | denied
 *   input     pending --inputAnswered--> done    pending --inputCancelled--> cancelled
 *
 * `close` encerra o que estiver aberto, qualquer que seja o tipo. Evento que não serve para a mensagem é ignorado.
 */
export type MessageEvent =
  | { type: "stepDone"; label?: string; detail?: string; tool?: ToolTrace }
  | { type: "stepFailed"; detail?: string; tool?: ToolTrace }
  | { type: "thinkingText"; text: string }
  | { type: "thinkingDone"; text: string; ms: number }
  | { type: "agentText"; text: string }
  | { type: "agentDone" }
  | { type: "approvalAnswered"; approved: boolean }
  | { type: "inputAnswered"; shown?: string; outcome?: { tone: Tone; text: string } }
  | { type: "inputCancelled" }
  | { type: "close"; stepOutcome: Exclude<StepStatus, "running"> };

const defined = <T extends object>(fields: T) => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;

function applyMessageEvent(m: RunMessage, event: MessageEvent): RunMessage {
  switch (m.kind) {
    case "step":
      if (m.status !== "running") return m;
      if (event.type === "stepDone") return { ...m, ...defined({ label: event.label, detail: event.detail, tool: event.tool }), status: "done" };
      if (event.type === "stepFailed") return { ...m, ...defined({ detail: event.detail, tool: event.tool }), status: "error" };
      if (event.type === "close") return { ...m, status: event.stepOutcome };
      return m;
    case "thinking":
      if (m.status !== "running") return m;
      if (event.type === "thinkingText") return { ...m, text: event.text };
      if (event.type === "thinkingDone") return { ...m, text: event.text, ms: event.ms, status: "done" };
      if (event.type === "close") return { ...m, status: "done" };
      return m;
    case "agent":
      if (!m.streaming) return m;
      if (event.type === "agentText") return { ...m, text: event.text };
      if (event.type === "agentDone" || event.type === "close") return { ...m, streaming: false };
      return m;
    case "approval":
      if (m.status !== "pending") return m;
      if (event.type === "approvalAnswered") return { ...m, status: event.approved ? "approved" : "denied" };
      // Uma aprovação ainda aberta quando a execução para conta como não permitida.
      if (event.type === "close") return { ...m, status: "denied" };
      return m;
    case "input":
      if (m.status !== "pending") return m;
      if (event.type === "inputAnswered") return { ...m, status: "done", shown: event.shown, outcome: event.outcome };
      if (event.type === "inputCancelled" || event.type === "close") return { ...m, status: "cancelled" };
      return m;
    default:
      return m;
  }
}

export function patchMessage(messages: RunMessage[], messageId: string, event: MessageEvent): RunMessage[] {
  return messages.map(m => (m.id === messageId ? applyMessageEvent(m, event) : m));
}

/** Fecha tudo o que estava em andamento na conversa quando a execução para: nada fica girando nem piscando. */
export function closeOpenMessages(messages: RunMessage[], stepOutcome: Exclude<StepStatus, "running">): RunMessage[] {
  return messages.map(m => applyMessageEvent(m, { type: "close", stepOutcome }));
}
