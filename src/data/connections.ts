import type { Action } from "./types";

export type ExecMode = "doable" | "chatgpt" | "local" | "openrouter" | "byok" | "external";
export type PlanId = "free" | "plus" | "familia";
export type ByokProvider = "anthropic" | "openai" | "google" | "openrouter";
export type ExternalAgentId = "claude-code" | "codex" | "copilot";
export type LocalRuntimeId = "lmstudio" | "ollama";

export interface ModeInfo {
  id: ExecMode;
  name: string;
  summary: string;
  badge: string;
  recommended?: boolean;
}

export const modes: ModeInfo[] = [
  {
    id: "doable",
    name: "Agente do Doable",
    summary: "Funciona na hora, sem instalar nada. Grátis para começar, com planos para quem usa mais.",
    badge: "Recomendado",
    recommended: true,
  },
  {
    id: "chatgpt",
    name: "Meu plano do ChatGPT",
    summary: "Já paga o ChatGPT Plus ou Pro? As ações usam o seu plano, sem custo extra.",
    badge: "Plus e Pro",
  },
  {
    id: "local",
    name: "IA local",
    summary: "Roda no seu computador, sem internet e sem custo por uso. Precisa de uma placa de vídeo boa.",
    badge: "Privado",
  },
  {
    id: "openrouter",
    name: "Minha conta OpenRouter",
    summary: "Você paga direto ao OpenRouter só pelo que usar, com o teto que escolher.",
    badge: "Avançado",
  },
  {
    id: "byok",
    name: "Minha chave de API",
    summary: "Para quem já tem chave da Anthropic, OpenAI, Google ou OpenRouter.",
    badge: "Avançado",
  },
  {
    id: "external",
    name: "Agente externo",
    summary: "Claude Code, Codex ou Copilot CLI executam as ações.",
    badge: "Para devs",
  },
];

export const modeById = new Map(modes.map(m => [m.id, m]));

export interface Plan {
  id: PlanId;
  name: string;
  monthly: number;
  yearly: number;
  runs: number;
  blurb: string;
  points: string[];
  recommended?: boolean;
}

/** Preços de demonstração, em reais. Não são preços definidos. */
export const plans: Plan[] = [
  {
    id: "free",
    name: "Grátis",
    monthly: 0,
    yearly: 0,
    runs: 40,
    blurb: "Para resolver o básico de vez em quando.",
    points: ["40 execuções por mês", "Agente econômico", "Todas as ações verificadas"],
  },
  {
    id: "plus",
    name: "Plus",
    monthly: 19,
    yearly: 15,
    runs: 400,
    blurb: "Para quem usa o Doable toda semana.",
    points: ["400 execuções por mês", "Agente avançado para tarefas longas", "Investigações mais profundas", "Histórico completo"],
    recommended: true,
  },
  {
    id: "familia",
    name: "Família",
    monthly: 29,
    yearly: 23,
    runs: 1000,
    blurb: "Para cuidar dos computadores da casa toda.",
    points: ["1.000 execuções por mês", "Até 5 computadores", "Coleções compartilhadas com a família", "Tudo do Plus"],
  },
];

export const planById = new Map(plans.map(p => [p.id, p]));

export const byokProviders: { value: ByokProvider; label: string; prefix: string }[] = [
  { value: "anthropic", label: "Anthropic", prefix: "sk-ant-" },
  { value: "openai", label: "OpenAI", prefix: "sk-" },
  { value: "google", label: "Google", prefix: "AIza" },
  { value: "openrouter", label: "OpenRouter", prefix: "sk-or-" },
];

export interface ExternalAgent {
  id: ExternalAgentId;
  name: string;
  how: string;
  requires: string;
}

export const externalAgents: ExternalAgent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    how: "O Doable abre o Claude Code oficial, sem modificação, e você entra com a sua conta Claude pelo login da própria Anthropic.",
    requires: "Claude Code instalado e um plano pago da Anthropic.",
  },
  {
    id: "codex",
    name: "Codex CLI",
    how: "O Doable entrega o prompt ao Codex, que usa o seu login do ChatGPT.",
    requires: "Codex CLI instalado e conta do ChatGPT.",
  },
  {
    id: "copilot",
    name: "GitHub Copilot CLI",
    how: "O Doable entrega o prompt ao Copilot CLI, que conta como pedidos da sua assinatura.",
    requires: "Copilot CLI instalado e assinatura do GitHub Copilot.",
  },
];

export const externalById = new Map(externalAgents.map(a => [a.id, a]));

/** Custo estimado de uma execução num modelo econômico, em dólares (ver docs/03-custos.md). */
export function estimateUsd(action: Action | null): number {
  if (!action) return 0.0006;
  return 0.0008 + 0.0005 * action.sim.tools.length + (action.sim.approval ? 0.0004 : 0);
}

