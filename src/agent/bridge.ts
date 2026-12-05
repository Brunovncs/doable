import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { AgentId } from "@/data/agents";
import type { CloudProvider, LocalRuntimeId } from "@/data/connections";
import type { BuiltinGroup } from "@/data/types";
import type { ChatMessage } from "@/state/types";

/** O OpenDoo só roda no app desktop: no navegador (o preview do Vite) a tela pede para abrir o app. */
export const desktop = isTauri();

export interface LocalModel {
  id: string;
  name: string;
  kind: string;
  publisher?: string | null;
  arch?: string | null;
  quantization?: string | null;
  sizeBytes?: number | null;
  params?: string | null;
  maxContext?: number | null;
  loaded: boolean;
  instanceId?: string | null;
  loadedContext?: number | null;
  tools?: boolean | null;
  vision?: boolean | null;
  reasoning?: boolean | null;
}

export interface Probe {
  root: string;
  models: LocalModel[];
}

export interface Hardware {
  os: string;
  cpu: string;
  threads: number;
  ramTotal: number;
  ramAvailable: number;
  gpus: { name: string; vramBytes: number; sharedBytes: number }[];
}

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatRequest {
  runId: string;
  runtime: LocalRuntimeId;
  baseUrl: string;
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  temperature?: number;
  reasoning?: boolean;
  maxTokens?: number;
  toolChoice?: "none" | "auto" | "required";
}

export type ChatEvent = { type: "reasoning"; text: string } | { type: "content"; text: string } | { type: "tool"; index: number; name: string };

export interface ChatOutcome {
  content: string;
  reasoning: string;
  /** `extraContent`: o que o provedor manda junto da chamada e precisa voltar igual na próxima volta (Gemini). */
  toolCalls: { id: string; name: string; arguments: string; extraContent?: unknown }[];
  finishReason?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  reasoningTokens?: number | null;
  ttftMs?: number | null;
  elapsedMs: number;
  cancelled: boolean;
  /** Custo da volta em dólares, quando o provedor informa (OpenRouter). */
  costUsd?: number | null;
}

export interface DownloadJob {
  job_id?: string;
  status: "downloading" | "paused" | "completed" | "failed" | "already_downloaded";
  total_size_bytes?: number;
  downloaded_bytes?: number;
  bytes_per_second?: number;
  estimated_completion?: string;
}

export const probe = (runtime: LocalRuntimeId, baseUrl: string) => invoke<Probe>("local_probe", { runtime, baseUrl });

export const loadModel = (runtime: LocalRuntimeId, baseUrl: string, model: string, contextLength: number) =>
  invoke<{ instanceId: string; loadTimeSeconds?: number | null; contextLength?: number | null }>("local_load", { runtime, baseUrl, model, contextLength });

export const unloadModel = (runtime: LocalRuntimeId, baseUrl: string, instanceId: string) => invoke<void>("local_unload", { runtime, baseUrl, instanceId });

export const downloadModel = (baseUrl: string, model: string) => invoke<DownloadJob>("local_download", { baseUrl, model, quantization: null });

export const downloadStatus = (baseUrl: string, jobId: string) => invoke<DownloadJob>("local_download_status", { baseUrl, jobId });

export const hardware = () => invoke<Hardware>("system_hardware");

export const cancelChat = (runId: string) => invoke<void>("local_cancel", { runId });

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; title?: string };
}

export interface McpStart {
  tools: McpTool[];
  instructions?: string | null;
  serverName?: string | null;
  serverVersion?: string | null;
  ms: number;
  firstRun: boolean;
}

export interface McpCallResult {
  content?: { type: string; text?: string }[];
  structuredContent?: unknown;
  isError?: boolean;
}

/** O que o Rust precisa para rodar um MCP: um pacote do npm (com a versão mínima do Node) ou um grupo embutido no OpenDoo. */
export interface McpSpec {
  id: string;
  builtin?: BuiltinGroup;
  package?: string;
  node?: number;
  args?: string[];
  env?: Record<string, string>;
}

export const mcpStart = (spec: McpSpec) => invoke<McpStart>("mcp_start", { spec });

export const mcpCall = (id: string, name: string, args: Record<string, unknown>) => invoke<McpCallResult>("mcp_call", { id, name, arguments: args });

export const mcpStop = (id: string) => invoke<void>("mcp_stop", { id });

/** Ids dos MCPs cujo processo está vivo agora. */
export const mcpRunning = () => invoke<string[]>("mcp_running");

export function chat(request: ChatRequest, onEvent: (event: ChatEvent) => void): Promise<ChatOutcome> {
  const channel = new Channel<ChatEvent>();
  channel.onmessage = onEvent;
  return invoke<ChatOutcome>("local_chat", { request, onEvent: channel });
}

// ---------- Modelos na nuvem: OpenRouter e chave de API (src-tauri/src/cloud.rs) ----------

/** As chaves ficam no cofre de senhas do Windows; a tela só recebe os 4 últimos caracteres. */
export const cloudKeySave = (provider: CloudProvider, key: string) => invoke<{ provider: CloudProvider; last4: string }>("cloud_key_save", { provider, key });
export const cloudKeyInfo = (provider: CloudProvider) => invoke<{ saved: boolean; last4: string | null }>("cloud_key_info", { provider });
export const cloudKeyDelete = (provider: CloudProvider) => invoke<void>("cloud_key_delete", { provider });

export type OpenRouterSignInEvent = { type: "url"; url: string } | { type: "exchanging" };

/**
 * Login do OpenRouter no navegador (PKCE): o OpenRouter devolve uma chave da conta da pessoa, guardada no cofre.
 * Cancelado, falha com o texto "cancelado" (confira com `isCancelled`).
 */
export function openRouterSignIn(onEvent: (event: OpenRouterSignInEvent) => void) {
  const channel = new Channel<OpenRouterSignInEvent>();
  channel.onmessage = onEvent;
  return invoke<{ provider: CloudProvider; last4: string }>("openrouter_sign_in", { onEvent: channel });
}
export const openRouterSignInCancel = () => invoke<void>("openrouter_sign_in_cancel");

/**
 * Créditos em dólares. A chave do login não lê os créditos da conta: aí vale o que esta chave gastou e o limite
 * dela (`scope: "key"`; `total` nulo é sem limite).
 */
export const openRouterCredits = () => invoke<{ total: number | null; used: number; remaining: number | null; scope: "account" | "key" }>("openrouter_credits");

export interface CloudModelInfo {
  id: string;
  name: string;
  tools: boolean;
  contextLength?: number | null;
  /** Dólares por milhão de tokens, quando o provedor informa. */
  priceIn?: number | null;
  priceOut?: number | null;
}

export const cloudModels = (provider: CloudProvider) => invoke<CloudModelInfo[]>("cloud_models", { provider });

export interface CloudChatRequest {
  runId: string;
  provider: CloudProvider;
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  temperature?: number;
  reasoning?: boolean;
  maxTokens?: number;
  toolChoice?: "none" | "auto" | "required";
}

/** Mesmos eventos e resultado da IA local; cancela com `cancelChat`. */
export function cloudChat(request: CloudChatRequest, onEvent: (event: ChatEvent) => void): Promise<ChatOutcome> {
  const channel = new Channel<ChatEvent>();
  channel.onmessage = onEvent;
  return invoke<ChatOutcome>("cloud_chat", { request, onEvent: channel });
}

// ---------- Agentes de IA instalados (src-tauri/src/agents.rs) ----------

/** Uma janela de cota do plano, como o próprio agente informa (src-tauri/src/agents.rs, `agent_usage`). */
export interface UsageWindow {
  /** Os modelos que dividem esta cota, quando o plano separa ("Gemini Models"; a semana do Fable no Claude). */
  group: string | null;
  /** Duração da janela em minutos (300 = 5 horas, 10080 = semana). */
  minutes: number | null;
  /** De 0 a 1. */
  used: number;
  /** Segundos desde 1970. */
  resetsAt: number | null;
  /** ISO, ou o texto do Claude Code ("Dec 5, 12:29am", no fuso do computador). */
  resetsText: string | null;
}

export interface AgentUsage {
  /** `false`: este agente não informa o uso do plano. */
  supported: boolean;
  windows: UsageWindow[];
}

export interface AgentFound {
  id: AgentId;
  path: string | null;
  version: string | null;
  /** A cópia que o OpenDoo instalou (dá para atualizar e remover). */
  managed: boolean;
}

export interface AgentStatus {
  installed: boolean;
  path: string | null;
  version: string | null;
  managed: boolean;
  /** `null`: o programa não respondeu, então não dá para saber. */
  signedIn: boolean | null;
  account: string | null;
  plan: string | null;
  detail: string | null;
  /** Os modelos que o agente oferece para a conta. Vazio quando não deu para perguntar. */
  models: ModelOption[];
  /** O que o agente usa quando ninguém escolhe. */
  defaultModel: string | null;
}

export interface ModelOption {
  id: string;
  name: string;
  description: string | null;
}

export type SignInEvent = { type: "url"; url: string };

export type AgentToolKind = "execute" | "edit" | "read" | "search" | "fetch" | "delete" | "move" | "think" | "other";

export type AgentEvent =
  | { type: "session"; id: string }
  | { type: "text"; text: string }
  | { type: "thought"; text: string }
  | { type: "tool"; id: string; title: string; kind: AgentToolKind; status: "running" | "done" | "failed"; detail: string | null }
  | { type: "permission"; request: number; title: string; kind: AgentToolKind; detail: string | null }
  | { type: "denied"; tool: string; detail: string }
  | { type: "limits"; fiveHour: number | null; sevenDay: number | null }
  | { type: "notice"; text: string };

export interface AgentRunRequest {
  runId: string;
  agent: AgentId;
  prompt: string;
  session?: string | null;
  mcps?: McpSpec[];
  grant?: string[];
  elevated?: boolean;
  /** `null`: o padrão do próprio agente. */
  model?: string | null;
}

export interface AgentOutcome {
  session: string | null;
  text: string;
  error: string | null;
  cancelled: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  ms: number;
}

/** Instalar pelo OpenDoo (src-tauri/src/agent_install.rs). */
export type InstallEvent =
  | { phase: "resolving" }
  | { phase: "downloading"; version: string; received: number; total: number | null }
  | { phase: "verifying" }
  | { phase: "extracting" }
  | { phase: "checking" };

export interface InstallOutcome {
  version: string;
  path: string;
  /** `false`: já estava na versão mais nova. */
  updated: boolean;
}

export function installAgent(id: AgentId, onEvent: (event: InstallEvent) => void): Promise<InstallOutcome> {
  const channel = new Channel<InstallEvent>();
  channel.onmessage = onEvent;
  return invoke<InstallOutcome>("agent_install", { id, onEvent: channel });
}

export const cancelAgentInstall = (id: AgentId) => invoke<void>("agent_install_cancel", { id });

export const uninstallAgent = (id: AgentId) => invoke<void>("agent_uninstall", { id });

export const scanAgents = () => invoke<AgentFound[]>("agents_scan");

export const agentStatus = (id: AgentId) => invoke<AgentStatus>("agent_status", { id });

/** `api`: o login com uma conta da API (cobrada por uso), no lugar da assinatura. */
export function agentSignIn(id: AgentId, onEvent: (event: SignInEvent) => void, api = false): Promise<void> {
  const channel = new Channel<SignInEvent>();
  channel.onmessage = onEvent;
  return invoke<void>("agent_sign_in", { id, api, onEvent: channel });
}

export const cancelAgentSignIn = (id: AgentId) => invoke<void>("agent_sign_in_cancel", { id });

export const agentUsage = (id: AgentId) => invoke<AgentUsage>("agent_usage", { id });

export function agentRun(request: AgentRunRequest, onEvent: (event: AgentEvent) => void): Promise<AgentOutcome> {
  const channel = new Channel<AgentEvent>();
  channel.onmessage = onEvent;
  return invoke<AgentOutcome>("agent_run", { request, onEvent: channel });
}

export const answerAgentPermission = (runId: string, request: number, allow: boolean) => invoke<void>("agent_permission", { runId, request, allow });

export const cancelAgentRun = (runId: string) => invoke<void>("agent_cancel", { runId });

/** Abre um endereço https no navegador padrão. */
export function openLink(url: string) {
  if (desktop) void invoke<void>("open_link", { url }).catch(() => undefined);
  else window.open(url, "_blank", "noopener");
}

/** Mensagem de erro do Rust (string) ou de qualquer outra coisa, em texto. */
export const errorText = (error: unknown): string => (typeof error === "string" ? error : error instanceof Error ? error.message : (JSON.stringify(error) ?? String(error)));

/** O erro que o Rust devolve quando a pessoa cancela ("cancelado"), aceito também em inglês caso ele siga o idioma do app. */
export const isCancelled = (text: string): boolean => /^(cancelado|cancell?ed)$/i.test(text.trim());
