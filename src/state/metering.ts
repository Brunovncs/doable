import { byokProviders, estimateUsd, externalById, planById } from "@/data/connections";
import { localById } from "@/data/local";
import { desktop } from "@/agent/bridge";
import type { Action } from "@/data/types";
import { formatUsd } from "@/lib/format";
import type { Consumption } from "./reducer";
import type { Connection, RunMessage } from "./types";

type Limit = Omit<Extract<RunMessage, { kind: "limit" }>, "id" | "kind">;
export type Gate = { ok: true; consumption: Consumption; costNote: string } | { ok: false; limit: Limit };

const providerLabel = (id: string) => byokProviders.find(p => p.value === id)?.label ?? id;

/** Quem executa, em uma frase curta. */
export function describeVia(c: Connection): string {
  switch (c.mode) {
    case "chatgpt":
      return `Seu ChatGPT ${c.chatgpt.plan}`;
    case "openrouter":
      return "Sua conta OpenRouter";
    case "byok":
      return c.byok ? `API ${providerLabel(c.byok.provider)} (sua chave)` : "Sua chave de API";
    case "local":
      return c.local.model ? `IA local · ${c.local.modelName ?? c.local.model}` : "IA local";
    case "external":
      return externalById.get(c.external.agent)?.name ?? "Agente externo";
    default:
      return `Agente do Doable · ${planById.get(c.plan)?.name ?? "Grátis"}`;
  }
}

/** Nome curto do modo, para a barra lateral. */
export function shortVia(c: Connection): string {
  switch (c.mode) {
    case "chatgpt":
      return `ChatGPT ${c.chatgpt.plan}`;
    case "openrouter":
      return "OpenRouter";
    case "byok":
      return c.byok ? `API ${providerLabel(c.byok.provider)}` : "Chave de API";
    case "local":
      return "IA local";
    case "external":
      return externalById.get(c.external.agent)?.name ?? "Agente externo";
    default:
      return `Doable ${planById.get(c.plan)?.name ?? "Grátis"}`;
  }
}

/** Resumo do uso atual, para a barra lateral e as configurações. */
export function usageSummary(c: Connection): string {
  switch (c.mode) {
    case "chatgpt":
      return c.chatgpt.connected ? `${formatPercent(c.chatgpt.usedPercent)} de ${c.chatgpt.capPercent}% na semana` : "Não conectado";
    case "openrouter":
      return c.openrouter.connected ? `${formatUsd(c.openrouter.balance)} de saldo` : "Não conectado";
    case "byok":
      return c.byok ? `${formatUsd(c.byok.spent)}/mês` : "Sem chave";
    case "local":
      return c.local.model && (desktop || c.local.detected) ? `Grátis · ${localById.get(c.local.runtime)?.name}` : "Não configurada";
    case "external":
      return c.external.detected ? "Uso na sua assinatura" : "Não encontrado";
    default: {
      const plan = planById.get(c.plan);
      return `${c.runsUsed} de ${plan?.runs ?? 0} execuções`;
    }
  }
}

export const formatPercent = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** Confere se a execução cabe no modo escolhido e diz quanto ela consome. */
export function gate(c: Connection, action: Action | null): Gate {
  const usd = estimateUsd(action);
  switch (c.mode) {
    case "chatgpt": {
      if (!c.chatgpt.connected) return notConnected();
      const percent = action ? 1.5 : 0.5;
      if (c.chatgpt.usedPercent + percent > c.chatgpt.capPercent) {
        return blocked(
          "Chegou ao limite semanal que você definiu",
          `Você deixou o Doable usar até ${c.chatgpt.capPercent}% do seu plano do ChatGPT por semana. Dá para aumentar esse limite nas configurações.`,
          "settings",
          "Ajustar limite",
        );
      }
      return { ok: true, consumption: { kind: "chatgpt", percent }, costNote: `${formatPercent(percent)} do limite semanal do seu ChatGPT` };
    }
    case "openrouter": {
      if (!c.openrouter.connected) return notConnected();
      if (c.openrouter.spent + usd > c.openrouter.monthlyCap) {
        return blocked("Teto mensal atingido", `Você definiu um teto de ${formatUsd(c.openrouter.monthlyCap)} por mês no OpenRouter.`, "settings", "Ajustar teto");
      }
      if (c.openrouter.balance < usd) {
        return blocked("Sem créditos no OpenRouter", "Adicione créditos na sua conta OpenRouter para continuar.", "settings", "Ver conta");
      }
      return { ok: true, consumption: { kind: "openrouter", usd }, costNote: `~${formatUsd(usd)} na sua conta OpenRouter` };
    }
    case "byok":
      if (!c.byok) return notConnected();
      return { ok: true, consumption: { kind: "byok", usd }, costNote: `~${formatUsd(usd)} na sua chave ${providerLabel(c.byok.provider)}` };
    case "local":
      // No desktop o runner procura o programa a cada execução e explica se não achar; o "encontrado" salvo pode estar velho.
      if (!c.local.model || (!desktop && !c.local.detected)) return notConnected();
      return { ok: true, consumption: { kind: "none" }, costNote: "Sem custo · roda no seu computador" };
    case "external": {
      if (!c.external.detected) return notConnected();
      const agent = externalById.get(c.external.agent)?.name ?? "agente";
      return { ok: true, consumption: { kind: "none" }, costNote: `Conta na sua assinatura do ${agent}` };
    }
    default: {
      const plan = planById.get(c.plan);
      const limit = plan?.runs ?? 0;
      if (c.runsUsed >= limit) {
        return blocked(
          `Você usou as ${limit} execuções do plano ${plan?.name} este mês`,
          "A franquia renova no dia 1. Para continuar agora, mude de plano ou escolha outro jeito de rodar as ações.",
          "plans",
          "Ver planos",
        );
      }
      return { ok: true, consumption: { kind: "runs", amount: 1 }, costNote: `Execução ${c.runsUsed + 1} de ${limit} do mês` };
    }
  }
}

function notConnected(): Gate {
  return blocked("Falta conectar", "O jeito de rodar as ações que você escolheu ainda não está conectado.", "connect", "Conectar");
}

function blocked(title: string, detail: string, cta: Limit["cta"], ctaLabel: string): Gate {
  return { ok: false, limit: { title, detail, cta, ctaLabel } };
}
