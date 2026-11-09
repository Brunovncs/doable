import type { ChatMessage, RunStatus } from "./types";

/**
 * O ciclo de vida de uma execução, num lugar só. Ninguém escreve `status` direto: o reducer aplica um evento e
 * esta tabela diz para onde ele leva. Evento que não está na tabela para o estado atual é ignorado.
 *
 *   running --ask--> waiting --answer--> running   (uma confirmação ou um pedido de senha ou de texto: `Run.wait`)
 *   running --finish--> done        running|waiting --fail--> failed
 *   running|waiting --cancel--> cancelled      running|waiting --interrupt--> interrupted (app fechado)
 *   done|failed|cancelled|interrupted --resume--> running   (mensagem de acompanhamento, depois do gate)
 *   blocked: final. A execução nunca começou porque não passou no gate.
 */
export type RunEvent = "ask" | "answer" | "finish" | "fail" | "cancel" | "interrupt" | "resume";

const table: Record<RunStatus, Partial<Record<RunEvent, RunStatus>>> = {
  running: { ask: "waiting", finish: "done", fail: "failed", cancel: "cancelled", interrupt: "interrupted" },
  waiting: { answer: "running", fail: "failed", cancel: "cancelled", interrupt: "interrupted" },
  done: { resume: "running" },
  failed: { resume: "running" },
  cancelled: { resume: "running" },
  interrupted: { resume: "running" },
  blocked: {},
};

export function nextStatus(status: RunStatus, event: RunEvent): RunStatus | null {
  return table[status]?.[event] ?? null;
}

export const isActive = (status: RunStatus) => status === "running" || status === "waiting";

/** Dá para continuar a conversa: a execução terminou de algum jeito, mas não foi barrada pelo gate. */
export const canResume = (status: RunStatus) => nextStatus(status, "resume") !== null;

/**
 * Garante que todo pedido de ferramenta do modelo tenha uma resposta no histórico. Sem isso, cancelar entre duas
 * ferramentas deixa um `tool_call` órfão, e a próxima mensagem de acompanhamento é recusada pelo servidor.
 */
export function sealHistory(history: ChatMessage[]): ChatMessage[] {
  const answered = new Set(history.filter(m => m.role === "tool").map(m => (m as { tool_call_id: string }).tool_call_id));
  const out: ChatMessage[] = [];
  for (const m of history) {
    out.push(m);
    if (m.role !== "assistant" || !m.tool_calls) continue;
    for (const call of m.tool_calls) {
      if (!answered.has(call.id)) out.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ erro: "Cancelado antes de rodar." }) });
    }
  }
  return out;
}
