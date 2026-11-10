import type { ByokProvider, ExecMode, ExternalAgentId, LocalRuntimeId, PlanId } from "@/data/connections";
import type { InputField, SimResultItem, Tone, Visual } from "@/data/types";

export type LimitCta = "plans" | "connect" | "settings";

/** Uma chamada de ferramenta feita pelo modelo, com o que entrou e o que voltou. */
export interface ToolTrace {
  name: string;
  args: unknown;
  result?: unknown;
  /** De onde veio o resultado: lido de verdade neste PC, simulado, ou ferramenta interna do Doable. */
  source: "native" | "sim" | "doable" | "mcp";
  ms?: number;
  /** Blocos montados do resultado inteiro de um MCP, antes do corte do que vai para o modelo. */
  visuals?: Visual[];
}

export type RunMessage =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "prompt"; text: string }
  | { id: string; kind: "agent"; text: string; streaming?: boolean }
  | { id: string; kind: "thinking"; text: string; status: "running" | "done"; ms?: number }
  | { id: string; kind: "step"; label: string; detail?: string; status: "running" | "done" | "error"; tool?: ToolTrace }
  | { id: string; kind: "approval"; title: string; detail: string; items?: { label: string; meta?: string }[]; status: "pending" | "approved" | "denied" }
  /** `shown` é o que fica na tela depois de enviar (a senha vira pontos); `outcome`, o resultado da conferência. */
  | { id: string; kind: "input"; field: InputField; status: "pending" | "done" | "cancelled"; shown?: string; outcome?: { tone: Tone; text: string } }
  | { id: string; kind: "visual"; visual: Visual }
  | { id: string; kind: "result"; title: string; items: SimResultItem[] }
  | { id: string; kind: "suggestions"; actionIds: string[] }
  | { id: string; kind: "error"; title: string; detail: string }
  | { id: string; kind: "limit"; title: string; detail: string; cta: LimitCta; ctaLabel: string };

export type ApprovalMessage = Extract<RunMessage, { kind: "approval" }>;
export type InputMessage = Extract<RunMessage, { kind: "input" }>;

/** Um passo do roteiro simulado, consumido pelo motor com o atraso indicado. */
export type SimEvent =
  | { type: "message"; delay: number; message: RunMessage }
  | { type: "stepDone"; delay: number; stepId: string }
  | { type: "mcpInstalled"; delay: number; mcpId: string }
  | { type: "approval"; delay: number; message: ApprovalMessage; onApprove: SimEvent[]; onDeny: SimEvent[] }
  /** Espera a pessoa preencher um pedido; `onSubmit` segue depois, `onCancel` se ela desistir. */
  | { type: "input"; delay: number; message: InputMessage; onSubmit: SimEvent[]; onCancel: SimEvent[] }
  | { type: "finish"; delay: number };

export type RunStatus = "running" | "waiting" | "done" | "cancelled" | "interrupted" | "blocked" | "failed";

/**
 * O que a execução espera da pessoa: uma confirmação ou um pedido preenchido. Existe se, e só se, `status` é
 * "waiting", e aponta a mensagem que está aberta. Os ramos são do roteiro simulado; ao vivo, quem segue é o runner.
 */
export type RunWait =
  | { kind: "approval"; messageId: string; branches?: { onApprove: SimEvent[]; onDeny: SimEvent[] } }
  | { kind: "input"; messageId: string; branches?: { onSubmit: SimEvent[]; onCancel: SimEvent[] } };

/** Mensagem no formato da API de chat (compatível com OpenAI), guardada para continuar a conversa. */
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface RunStats {
  model: string;
  turns: number;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  /** Tempo total de geração, sem contar as ferramentas. */
  modelMs: number;
  /** Tempo gerando tokens (sem o processamento do prompt), para calcular tokens por segundo. */
  generationMs: number;
  /** Do início ao fim da execução. */
  elapsedMs: number;
  firstTokenMs?: number;
}

export interface Run {
  id: string;
  actionId: string | null;
  title: string;
  startedAt: number;
  status: RunStatus;
  messages: RunMessage[];
  /** Só o motor `sim` usa a fila; no `local` ela fica vazia. */
  queue: SimEvent[];
  /** `sim` avança por roteiro; `local` é um modelo de verdade rodando neste computador. */
  engine: "sim" | "local";
  history?: ChatMessage[];
  stats?: RunStats;
  /** Quem executou, como texto para a tela ("Agente do Doable", "Claude Code"...). */
  via: string;
  /** Quanto a execução custou ou consumiu, como texto. */
  costNote: string;
  wait?: RunWait;
}

export interface CustomCategory {
  id: string;
  name: string;
  actionIds: string[];
}

export interface LocalConfig {
  runtime: LocalRuntimeId;
  baseUrl: string;
  /** Só a simulação do navegador usa: no app desktop, quem diz se o programa está aberto é a busca de verdade. */
  detected: boolean;
  model: string | null;
  /** Nome amigável do modelo escolhido, para a tela. */
  modelName: string | null;
  reasoning: boolean;
  showReasoning: boolean;
  temperature: number;
  contextLength: number;
  maxTurns: number;
  toolCheck: { model: string; ok: boolean; ms: number; at: number } | null;
}

/**
 * `mode` é o jeito ativo de rodar as ações; o resto são os dados de cada jeito. Se o modo ativo está pronto para
 * rodar é sempre calculado por `isReady` (connection.ts), nunca guardado.
 */
export interface Connection {
  mode: ExecMode | null;
  plan: PlanId;
  billing: "monthly" | "yearly";
  /** Execuções usadas no mês, no agente do Doable. */
  runsUsed: number;
  chatgpt: { connected: boolean; plan: "Plus" | "Pro"; capPercent: number; usedPercent: number };
  openrouter: { connected: boolean; balance: number; monthlyCap: number; spent: number };
  /** Só os últimos 4 caracteres: a chave de verdade nunca é guardada nesta demonstração. */
  byok: { provider: ByokProvider; last4: string; spent: number } | null;
  external: { agent: ExternalAgentId; detected: boolean };
  local: LocalConfig;
}

export interface Settings {
  name: string;
  theme: "light" | "dark";
  accent: "neutral" | "violet" | "blue" | "green" | "coral";
  checkUpdates: boolean;
}

export interface AppState {
  installed: Record<string, { enabled: boolean }>;
  favorites: string[];
  customCategories: CustomCategory[];
  installedMcps: string[];
  runs: Run[];
  /** Já passou pela tela de boas-vindas. Separado de `connection.mode` para desconectar não voltar ao começo. */
  onboarded: boolean;
  settings: Settings;
  connection: Connection;
}
