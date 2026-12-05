import { agentName } from "@/data/agents";
import { byokProviders } from "@/data/connections";
import { locale, texts } from "@/i18n";
import { formatUsd } from "@/lib/format";
import { isReady } from "./connection";
import { currentMonth } from "./reducer";
import type { Connection, RunMessage } from "./types";

type Limit = Omit<Extract<RunMessage, { kind: "limit" }>, "id" | "kind">;
export type Gate = { ok: true } | { ok: false; limit: Limit };

const providerLabel = (id: string) => byokProviders.find(p => p.value === id)?.label ?? id;

const t = texts({
  en: {
    yourOpenRouter: "Your OpenRouter account",
    api: (provider: string) => `${provider} API`,
    yourKey: "Your API key",
    localAi: "Local AI",
    nothing: "Nothing connected",
    apiKey: "API key",
    connect: "Connect",
    thisMonth: (spent: string) => `${spent} this month`,
    ofCap: (cap: string) => ` of ${cap}`,
    notConnected: "Not connected",
    keyEnding: (last4: string) => `Key ending in ${last4}`,
    noKey: "No key",
    notSetUp: "Not set up",
    fiveHours: (p: string) => `${p} in the last 5 hours`,
    week: (p: string) => `${p} this week`,
    planUsage: (parts: string) => `Plan usage: ${parts}`,
    capReached: "Monthly cap reached",
    capReachedDetail: (cap: string) => `You set a cap of ${cap} a month on OpenRouter, and this month's spending has already reached it.`,
    adjustCap: "Adjust cap",
    connectAi: "Connect an AI",
    connectAiDetail: "Actions need an AI to work.",
    stopped: "Stopped: monthly cap reached",
    stoppedDetail: (cap: string, spent: string) =>
      `You set a cap of ${cap} a month on OpenRouter, and this conversation reached it (${spent} spent this month). Nothing else was sent to the model.`,
  },
  "pt-BR": {
    yourOpenRouter: "Sua conta OpenRouter",
    api: (provider: string) => `API ${provider}`,
    yourKey: "Sua chave de API",
    localAi: "IA local",
    nothing: "Nada conectado",
    apiKey: "Chave de API",
    connect: "Conectar",
    thisMonth: (spent: string) => `${spent} este mês`,
    ofCap: (cap: string) => ` de ${cap}`,
    notConnected: "Não conectado",
    keyEnding: (last4: string) => `Chave terminada em ${last4}`,
    noKey: "Sem chave",
    notSetUp: "Não configurada",
    fiveHours: (p: string) => `${p} nas últimas 5 horas`,
    week: (p: string) => `${p} na semana`,
    planUsage: (parts: string) => `Uso do plano: ${parts}`,
    capReached: "Teto do mês atingido",
    capReachedDetail: (cap: string) => `Você definiu um teto de ${cap} por mês no OpenRouter, e o gasto deste mês já chegou nele.`,
    adjustCap: "Ajustar teto",
    connectAi: "Conecte uma IA",
    connectAiDetail: "As ações precisam de uma IA para funcionar.",
    stopped: "Parei: teto do mês atingido",
    stoppedDetail: (cap: string, spent: string) =>
      `Você definiu um teto de ${cap} por mês no OpenRouter, e esta conversa chegou nele (${spent} gastos este mês). Nada mais foi pedido ao modelo.`,
  },
  es: {
    yourOpenRouter: "Tu cuenta de OpenRouter",
    api: (provider: string) => `API de ${provider}`,
    yourKey: "Tu clave de API",
    localAi: "IA local",
    nothing: "Nada conectado",
    apiKey: "Clave de API",
    connect: "Conectar",
    thisMonth: (spent: string) => `${spent} este mes`,
    ofCap: (cap: string) => ` de ${cap}`,
    notConnected: "No conectado",
    keyEnding: (last4: string) => `Clave que termina en ${last4}`,
    noKey: "Sin clave",
    notSetUp: "Sin configurar",
    fiveHours: (p: string) => `${p} en las últimas 5 horas`,
    week: (p: string) => `${p} en la semana`,
    planUsage: (parts: string) => `Uso del plan: ${parts}`,
    capReached: "Se alcanzó el límite del mes",
    capReachedDetail: (cap: string) => `Pusiste un límite de ${cap} por mes en OpenRouter, y el gasto de este mes ya lo alcanzó.`,
    adjustCap: "Ajustar límite",
    connectAi: "Conecta una IA",
    connectAiDetail: "Las acciones necesitan una IA para funcionar.",
    stopped: "Me detuve: se alcanzó el límite del mes",
    stoppedDetail: (cap: string, spent: string) =>
      `Pusiste un límite de ${cap} por mes en OpenRouter, y esta conversación lo alcanzó (${spent} gastados este mes). No se le pidió nada más al modelo.`,
  },
});

/** Quem executa, em uma frase curta. */
export function describeVia(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return c.openrouter.model ? `OpenRouter · ${c.openrouter.model.name}` : t().yourOpenRouter;
    case "byok":
      return c.byok ? `${t().api(providerLabel(c.byok.provider))}${c.byok.model ? ` · ${c.byok.model.name}` : ""}` : t().yourKey;
    case "local":
      return c.local.model ? `${t().localAi} · ${c.local.modelName ?? c.local.model}` : t().localAi;
    case "external":
      return c.external.account ? `${agentName(c.external.agent)} · ${c.external.account}` : agentName(c.external.agent);
    case null:
      return t().nothing;
  }
}

/** Nome curto do modo, para a barra lateral. */
export function shortVia(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return "OpenRouter";
    case "byok":
      return c.byok ? t().api(providerLabel(c.byok.provider)) : t().apiKey;
    case "local":
      return t().localAi;
    case "external":
      return agentName(c.external.agent);
    case null:
      return t().connect;
  }
}

/** Resumo do uso atual, para a barra lateral e as configurações. */
export function usageSummary(c: Connection): string {
  switch (c.mode) {
    case "openrouter":
      return c.openrouter.connected ? `${t().thisMonth(formatUsd(monthSpend(c)))}${c.openrouter.monthlyCap !== null ? t().ofCap(formatUsd(c.openrouter.monthlyCap)) : ""}` : t().notConnected;
    case "byok":
      return c.byok ? t().keyEnding(c.byok.last4) : t().noKey;
    case "local":
      return isReady(c, "local") ? "" : t().notSetUp;
    case "external":
      return c.external.connected ? limitsSummary(c) : t().notConnected;
    case null:
      return "";
  }
}

/** O uso do plano que o agente informou na última execução. Só o Claude Code informa, por enquanto. */
function limitsSummary(c: Connection): string {
  const limits = c.external.limits;
  if (!limits || (limits.fiveHour === null && limits.sevenDay === null)) return "";
  const parts: string[] = [];
  if (limits.fiveHour !== null) parts.push(t().fiveHours(formatPercent(limits.fiveHour * 100)));
  if (limits.sevenDay !== null) parts.push(t().week(formatPercent(limits.sevenDay * 100)));
  return t().planUsage(parts.join(", "));
}

const formatPercent = (n: number) => `${n.toLocaleString(locale(), { maximumFractionDigits: 1 })}%`;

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
    return blocked(t().capReached, t().capReachedDetail(formatUsd(cap)), "connect", t().adjustCap);
  }
  return { ok: true };
}

function notConnected(): Gate {
  return blocked(t().connectAi, t().connectAiDetail, "connect", t().connect);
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
    title: t().stopped,
    detail: t().stoppedDetail(formatUsd(cap), formatUsd(monthSpend(c))),
    cta: "connect",
    ctaLabel: t().adjustCap,
  };
}
