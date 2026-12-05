import type { AgentId } from "./agents";

export type ExecMode = "external" | "local" | "openrouter" | "byok";
export type ByokProvider = "anthropic" | "openai" | "google";
/** Quem atende um modelo na nuvem: o OpenRouter (pelo login) ou o provedor da chave da pessoa. */
export type CloudProvider = ByokProvider | "openrouter";
export type LocalRuntimeId = "lmstudio" | "ollama";

export interface ModeInfo {
  id: ExecMode;
  name: string;
  summary: string;
}

/** O primeiro é o padrão: a IA da conta que a pessoa já tem. */
export const modes: ModeInfo[] = [
  { id: "external", name: "A IA que você já usa", summary: "ChatGPT, Gemini, Claude e outras" },
  { id: "local", name: "IA local", summary: "Roda no seu PC" },
  { id: "openrouter", name: "OpenRouter", summary: "Centenas de modelos, paga por uso" },
  { id: "byok", name: "Chave de API", summary: "Anthropic, OpenAI ou Google" },
];

export const modeById = new Map(modes.map(m => [m.id, m]));

export const byokProviders: { value: ByokProvider; label: string; prefix: string }[] = [
  { value: "anthropic", label: "Anthropic", prefix: "sk-ant-" },
  { value: "openai", label: "OpenAI", prefix: "sk-" },
  { value: "google", label: "Google", prefix: "AIza" },
];

export type { AgentId };
