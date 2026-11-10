import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { LocalRuntimeId } from "@/data/connections";
import type { ChatMessage } from "@/state/types";

/** No app desktop a IA local é de verdade; no navegador, a detecção e as execuções são simuladas. */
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
  toolCalls: { id: string; name: string; arguments: string }[];
  finishReason?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  reasoningTokens?: number | null;
  ttftMs?: number | null;
  elapsedMs: number;
  cancelled: boolean;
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

export const nativeTool = (name: string) => invoke<unknown>("run_native_tool", { name });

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

export const mcpStart = (spec: { id: string; package: string; node: number; args?: string[]; env?: Record<string, string> }) => invoke<McpStart>("mcp_start", { spec });

export const mcpCall = (id: string, name: string, args: Record<string, unknown>) => invoke<McpCallResult>("mcp_call", { id, name, arguments: args });

export const mcpStop = (id: string) => invoke<void>("mcp_stop", { id });

/** Ids dos MCPs cujo processo está vivo agora. */
export const mcpRunning = () => invoke<string[]>("mcp_running");

export function chat(request: ChatRequest, onEvent: (event: ChatEvent) => void): Promise<ChatOutcome> {
  const channel = new Channel<ChatEvent>();
  channel.onmessage = onEvent;
  return invoke<ChatOutcome>("local_chat", { request, onEvent: channel });
}

/** Mensagem de erro do Rust (string) ou de qualquer outra coisa, em texto. */
export const errorText = (error: unknown) => (typeof error === "string" ? error : error instanceof Error ? error.message : JSON.stringify(error));
