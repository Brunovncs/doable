import { agentName } from "@/data/agents";
import { byokProviders } from "@/data/connections";
import { formatUsd } from "@/lib/format";
import { isReady } from "./connection";
import { currentMonth } from "./reducer";
import type { Connection, RunMessage } from "./types";

type Limit = Omit<Extract<RunMessage, { kind: "limit" }>, "id" | "kind">;
export type Gate = { ok: true } | { ok: false; limit: Limit };

const providerLabel = (id: string) => byokProviders.find(p => p.value === id)?.label ?? id;

/** Quem executa, em uma frase curta. */
export function describeVia(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return c.openrouter.model ? `OpenRouter · ${c.openrouter.model.name}` : "Sua conta OpenRouter";
    case "byok":
      return c.byok ? `API ${providerLabel(c.byok.provider)}${c.byok.model ? ` · ${c.byok.model.name}` : ""}` : "Sua chave de API";
    case "local":
      return c.local.model ? `IA local · ${c.local.modelName ?? c.local.model}` : "IA local";
    case "external":
      return c.external.account ? `${agentName(c.external.agent)} · ${c.external.account}` : agentName(c.external.agent);
    case null:
      return "Nada conectado";
  }
}

/** Nome curto do modo, para a barra lateral. */
export function shortVia(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return "OpenRouter";
    case "byok":
      return c.byok ? `API ${providerLabel(c.byok.provider)}` : "Chave de API";
    case "local":
      return "IA local";
    case "external":
      return agentName(c.external.agent);
    case null:
      return "Conectar";
  }
}

/** Resumo do uso atual, para a barra lateral e as configurações. */
export function usageSummary(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return c.openrouter.connected ? `${formatUsd(monthSpend(c))} este mês${c.openrouter.monthlyCap !== null ? ` de ${formatUsd(c.openrouter.monthlyCap)}` : ""}` : "Não conectado";
    case "byok":
      return c.byok ? `Chave terminada em ${c.byok.last4}` : "Sem chave";
    case "local":
      return isReady(c, "local") ? "" : "Não configurada";
    case "external":
      return c.external.connected ? limitsSummary(c) : "Não conectado";
    case null:
      return "";
  }
}

/** O uso do plano que o agente informou na última execução. Só o Claude Code informa, por enquanto. */
function limitsSummary(c: Connection): string {
  const limits = c.external.limits;
  if (!limits || (limits.fiveHour === null && limits.sevenDay === null)) return "";
  const parts: string[] = [];
  if (limits.fiveHour !== null) parts.push(`${formatPercent(limits.fiveHour * 100)} nas últimas 5 horas`);
  if (limits.sevenDay !== null) parts.push(`${formatPercent(limits.sevenDay * 100)} na semana`);
  return `Uso do plano: ${parts.join(", ")}`;
}

const formatPercent = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** O gasto do mês no OpenRouter, somado do custo que ele informa em cada resposta. Zera na virada do mês. */
export function monthSpend(c: Connection): number {
  return c.openrouter.spent.month === currentMonth() ? c.openrouter.spent.usd : 0;
}

/**
 * Confere se a execução pode começar no modo escolhido. Não há estimativa: o custo de verdade só se sabe depois de
 * cada resposta, e o teto do OpenRouter barra a próxima execução quando o gasto do mês chega nele.
 */
export function gate(c: Connection): Gate {
  if (!c.mode || !isReady(c, c.mode)) return notConnected();
  const cap = c.openrouter.monthlyCap;
  if (c.mode === "openrouter" && cap !== null && monthSpend(c) >= cap) {
    return blocked("Teto do mês atingido", `Você definiu um teto de ${formatUsd(cap)} por mês no OpenRouter, e o gasto deste mês já chegou nele.`, "connect", "Ajustar teto");
  }
  return { ok: true };
}

function notConnected(): Gate {
  return blocked("Conecte uma IA", "As ações precisam de uma IA para funcionar.", "connect", "Conectar");
}

function blocked(title: string, detail: string, cta: Limit["cta"], ctaLabel: string): Gate {
  return { ok: false, limit: { title, detail, cta, ctaLabel } };
}

/**
 * O teto do OpenRouter conferido no meio de uma execução, depois de cada resposta: `gate` só barra a próxima, e uma
 * execução longa podia passar do teto sem parar. Devolve o aviso quando o gasto do mês chegou no teto.
 */
export function capReachedDuringRun(c: Connection): Limit | null {
  const cap = c.openrouter.monthlyCap;
  if (cap === null || monthSpend(c) < cap) return null;
  return {
    title: "Parei: teto do mês atingido",
    detail: `Você definiu um teto de ${formatUsd(cap)} por mês no OpenRouter, e esta conversa chegou nele (${formatUsd(monthSpend(c))} gastos este mês). Nada mais foi pedido ao modelo.`,
    cta: "connect",
    ctaLabel: "Ajustar teto",
  };
}
