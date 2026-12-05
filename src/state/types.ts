import type { AgentId, ByokProvider, CloudProvider, ExecMode, LocalRuntimeId } from "@/data/connections";
import type { InputField, Tone, Visual } from "@/data/types";

export type LimitCta = "connect" | "settings";

/** Uma chamada de ferramenta feita pelo modelo, com o que entrou e o que voltou. */
export interface ToolTrace {
  name: string;
  args: unknown;
  result?: unknown;
  /** De onde veio o resultado: um MCP, ou uma ferramenta interna do OpenDoo (instalar MCP, conferir senha...). */
  source: "opendoo" | "mcp";
  /** O MCP que respondeu. Dois MCPs podem ter ferramentas com o mesmo nome (pc_overview). */
  mcpId?: string;
  ms?: number;
  /** Blocos montados do resultado inteiro de um MCP, antes do corte do que vai para o modelo. */
  visuals?: Visual[];
}

/** `stopped`: a execução foi cancelada (ou o app fechou) com o passo ainda em andamento. */
export type StepStatus = "running" | "done" | "error" | "stopped";

export type RunMessage =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "prompt"; text: string }
  | { id: string; kind: "agent"; text: string; streaming?: boolean }
  | { id: string; kind: "thinking"; text: string; status: "running" | "done"; ms?: number }
  | { id: string; kind: "step"; label: string; detail?: string; status: StepStatus; tool?: ToolTrace }
  /**
   * `allowAll` oferece também "Permitir tudo nesta conversa" (pedidos de um agente instalado); `same`, "Permitir os
   * próximos pedidos iguais", valendo só para os pedidos com a mesma chave (a mesma ferramenta ou o mesmo tipo).
   */
  | {
      id: string;
      kind: "approval";
      title: string;
      detail: string;
      items?: { label: string; meta?: string }[];
      allowAll?: boolean;
      same?: ApprovalScope;
      status: "pending" | "approved" | "denied";
    }
  /** `shown` é o que fica na tela depois de enviar (a senha vira pontos); `outcome`, o resultado da conferência. */
  | { id: string; kind: "input"; field: InputField; status: "pending" | "done" | "cancelled"; shown?: string; outcome?: { tone: Tone; text: string } }
  | { id: string; kind: "visual"; visual: Visual }
  | { id: string; kind: "suggestions"; actionIds: string[] }
  | { id: string; kind: "error"; title: string; detail: string }
  | { id: string; kind: "limit"; title: string; detail: string; cta: LimitCta; ctaLabel: string };

/** O que conta como "pedido igual": a chave compara, o rótulo explica na tela ("mover arquivos"). */
export interface ApprovalScope {
  key: string;
  label: string;
}

/**
 * O que a pessoa já liberou na conversa. Fica na execução, e não no loop: as mensagens seguintes da mesma conversa
 * herdam. `approved` são os itens de listas confirmadas; um pedido que bate com um deles passa sem novo cartão.
 */
export interface RunTrust {
  all?: boolean;
  same?: string[];
  approved?: string[];
}

export type ApprovalMessage = Extract<RunMessage, { kind: "approval" }>;
export type InputMessage = Extract<RunMessage, { kind: "input" }>;

export type RunStatus = "running" | "waiting" | "done" | "cancelled" | "interrupted" | "blocked" | "failed";

/**
 * O que a execução espera da pessoa: uma confirmação ou um pedido preenchido. Existe se, e só se, `status` é
 * "waiting", e aponta a mensagem que está aberta. Quem segue depois da resposta é o runner.
 */
export type RunWait = { kind: "approval" | "input"; messageId: string };

/** Mensagem no formato da API de chat (compatível com OpenAI), guardada para continuar a conversa. */
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown }[] }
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
  /** O que a execução custou, como o provedor informou (OpenRouter). */
  costUsd?: number;
}

interface RunBase {
  id: string;
  actionId: string | null;
  title: string;
  startedAt: number;
  status: RunStatus;
  messages: RunMessage[];
  stats?: RunStats;
  /** Quem executou, como texto para a tela ("IA local · Qwen3.6", "Claude Code · voce@exemplo.com"...). */
  via: string;
  /** Quanto a execução custou ou consumiu, como texto. */
  costNote: string;
  wait?: RunWait;
  trust?: RunTrust;
}

/**
 * O motor da execução e o que só ele guarda: `local` é um modelo rodando neste computador e `cloud` um modelo de um
 * provedor (OpenRouter ou a chave da pessoa), os dois com o histórico da conversa no formato da API; `agent` é um
 * agente instalado, com a sessão dele.
 */
export type RunEngine =
  | { engine: "local"; history: ChatMessage[] }
  | { engine: "cloud"; history: ChatMessage[]; provider: CloudProvider; model: string }
  | { engine: "agent"; agent: AgentRunState };

export type Run = RunBase & RunEngine;

export interface AgentRunState {
  id: AgentId;
  session?: string;
  /** Claude Code: ferramentas que a pessoa já liberou nesta conversa. */
  grant?: string[];
  /** Codex: a pessoa confirmou as mudanças, e as ferramentas de escrita dos MCPs ficam ligadas (o sandbox segue só de leitura). */
  elevated?: boolean;
  /** O modelo das próximas mensagens: o escolhido ao começar ou trocado no chat. Sem ele, o padrão do próprio agente. */
  model?: string;
}

export interface CustomCategory {
  id: string;
  name: string;
  actionIds: string[];
}

export interface LocalConfig {
  runtime: LocalRuntimeId;
  baseUrl: string;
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
  /** `null`: nada conectado ainda (a tela de configuração aparece ao abrir o app). */
  mode: ExecMode | null;
  openrouter: OpenRouterConfig;
  /** A chave fica no cofre de senhas do Windows; aqui só os 4 últimos caracteres, para a tela. */
  byok: { provider: ByokProvider; last4: string; model: CloudModel | null } | null;
  external: AgentConnection;
  local: LocalConfig;
}

/**
 * O agente escolhido. `connected` é o que a última conferência achou (instalado e com login); no app desktop cada
 * execução confere de novo, porque a pessoa pode ter saído da conta no próprio agente.
 */
export interface AgentConnection {
  agent: AgentId;
  connected: boolean;
  account: string | null;
  plan: string | null;
  /** Uso da janela do plano que o agente informou na última execução (o Claude Code informa), de 0 a 1. */
  limits?: { fiveHour: number | null; sevenDay: number | null; at: number };
  /** O modelo escolhido para cada agente (id do próprio agente). Sem escolha, o OpenDoo sugere um ao conectar. */
  models?: Partial<Record<AgentId, string>>;
}

export interface CloudModel {
  id: string;
  name: string;
}

/**
 * A conta do OpenRouter, conectada pelo login dele (a chave fica no cofre de senhas do Windows). O teto é do OpenDoo:
 * soma o custo que o OpenRouter informa em cada resposta e para de rodar quando o gasto do mês chega nele.
 */
export interface OpenRouterConfig {
  connected: boolean;
  last4: string | null;
  model: CloudModel | null;
  monthlyCap: number | null;
  spent: { month: string; usd: number };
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
