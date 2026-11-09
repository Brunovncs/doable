import { actionById, mcpById, passwordField } from "@/data/catalog";
import { localById } from "@/data/local";
import { buildPrompt, installLine } from "@/data/prompt";
import type { Action, InputField, Mcp, Tone } from "@/data/types";
import { uid } from "@/sim/script";
import { isActive, sealHistory } from "@/state/runMachine";
import { store } from "@/state/storeRef";
import type { ChatMessage, LocalConfig, RunMessage, RunStats, ToolTrace } from "@/state/types";
import { cancelChat, chat, errorText, loadModel, mcpCall, mcpStart, nativeTool, probe, type ChatOutcome, type McpCallResult, type ToolDef } from "./bridge";
import { actionSystem, chatSystem } from "./prompts";
import { approvalText, liveMcps, simulatedResult, toolLabel, toolsForAction, toolsForChat, type Route } from "./tools";

/** Maior resultado de ferramenta enviado ao modelo. O contexto padrão é de 16 mil tokens. */
const MAX_TOOL_TEXT = 12_000;

// ---------- Controle de cada execução ----------

/**
 * Cada vez que o loop começa (ou recomeça numa mensagem de acompanhamento) ganha um controle novo. O loop só
 * continua enquanto o seu controle for o atual, não tiver sido abortado e a execução ainda existir e estiver ativa.
 * Assim um loop cancelado nunca "volta à vida" quando a pessoa manda outra mensagem.
 */
interface Control {
  runId: string;
  aborted: boolean;
  waiter: ((approved: boolean) => void) | null;
  inputWaiter: ((answer: InputAnswer | null) => void) | null;
}

/** O que a caixa de pedido devolve. A senha em si nunca chega aqui: só a contagem da conferência. */
export interface InputAnswer {
  shown: string;
  outcome?: { tone: Tone; text: string };
  count?: number;
  error?: string;
}

const controls = new Map<string, Control>();

function begin(runId: string): Control {
  const previous = controls.get(runId);
  if (previous) abort(previous);
  const control: Control = { runId, aborted: false, waiter: null, inputWaiter: null };
  controls.set(runId, control);
  return control;
}

function abort(control: Control) {
  control.aborted = true;
  control.waiter?.(false);
  control.waiter = null;
  control.inputWaiter?.(null);
  control.inputWaiter = null;
}

const runOf = (id: string) => store().get().runs.find(r => r.id === id);

function alive(control: Control): boolean {
  if (control.aborted || controls.get(control.runId) !== control) return false;
  const run = runOf(control.runId);
  return Boolean(run && isActive(run.status));
}

export function resolveLiveApproval(runId: string, approved: boolean) {
  store().dispatch({ type: "resolveApproval", runId, approved });
  controls.get(runId)?.waiter?.(approved);
}

export function resolveLiveInput(runId: string, answer: InputAnswer | null) {
  store().dispatch({ type: "resolveInput", runId, cancelled: !answer, shown: answer?.shown, outcome: answer?.outcome });
  controls.get(runId)?.inputWaiter?.(answer);
}

function askInput(control: Control, field: InputField): Promise<InputAnswer | null> {
  const { dispatch } = store();
  dispatch({ type: "runAppend", runId: control.runId, message: { id: uid("input"), kind: "input", field, status: "pending" } });
  dispatch({ type: "runEvent", runId: control.runId, event: "askApproval" });
  return new Promise(resolve => {
    const settle = (answer: InputAnswer | null) => {
      window.clearInterval(watch);
      control.inputWaiter = null;
      resolve(answer);
    };
    const watch = window.setInterval(() => {
      const run = runOf(control.runId);
      if (control.aborted || !run || run.status === "cancelled") settle(null);
    }, 1000);
    control.inputWaiter = settle;
  });
}

export function cancelLive(runId: string) {
  store().dispatch({ type: "cancelRun", runId });
  const control = controls.get(runId);
  if (control) abort(control);
  cancelChat(runId).catch(() => undefined);
}

function askApproval(control: Control, title: string, detail: string): Promise<boolean> {
  const { dispatch } = store();
  dispatch({ type: "runAppend", runId: control.runId, message: { id: uid("approval"), kind: "approval", title, detail, status: "pending" } });
  dispatch({ type: "runEvent", runId: control.runId, event: "askApproval" });
  return new Promise(resolve => {
    const settle = (approved: boolean) => {
      window.clearInterval(watch);
      control.waiter = null;
      resolve(approved);
    };
    // Se a execução sumir (histórico limpo, demonstração restaurada), a espera termina como "não".
    const watch = window.setInterval(() => {
      const run = runOf(control.runId);
      if (control.aborted || !run || run.status === "cancelled") settle(false);
    }, 1000);
    control.waiter = settle;
  });
}

// ---------- Início das conversas ----------

export const actionHistory = (action: Action): ChatMessage[] => [
  { role: "system", content: actionSystem(action.name) },
  { role: "user", content: buildPrompt(action) },
];

export const chatHistory = (text: string): ChatMessage[] => [
  { role: "system", content: chatSystem() },
  { role: "user", content: text },
];

// ---------- Loop do agente ----------

const append = (runId: string, message: RunMessage) => store().dispatch({ type: "runAppend", runId, message });
const patch = (runId: string, messageId: string, change: Record<string, unknown>) => store().dispatch({ type: "runPatchMessage", runId, messageId, patch: change });

/** Alguns runtimes devolvem o raciocínio dentro do texto, entre `<think>` e `</think>`. */
export function splitThink(text: string): { reasoning: string; content: string } {
  const match = /^\s*<think>([\s\S]*?)(<\/think>|$)/.exec(text);
  if (!match) return { reasoning: "", content: text };
  return { reasoning: match[1].trim(), content: text.slice(match[0].length).trimStart() };
}

/** Roda (ou continua) uma execução com a IA local até o modelo responder sem pedir ferramentas. */
export async function driveLocalRun(runId: string): Promise<void> {
  const { dispatch } = store();
  const run = runOf(runId);
  if (!run?.history) return;
  const control = begin(runId);
  const cfg = store().get().connection.local;
  const action = run.actionId ? actionById.get(run.actionId) : undefined;
  let history = [...run.history];
  const stats: RunStats = run.stats
    ? { ...run.stats }
    : { model: cfg.modelName ?? cfg.model ?? "modelo local", turns: 0, promptTokens: 0, completionTokens: 0, reasoningTokens: 0, modelMs: 0, generationMs: 0, elapsedMs: 0 };
  const started = performance.now();
  const previousElapsed = stats.elapsedMs;
  // Depois de recusar uma mudança sem explicação, a volta seguinte vai sem ferramentas: o modelo tem de escrever.
  let forceText = false;
  const explained = () => history.some(m => m.role === "assistant" && m.content.trim().length >= 120);

  const save = () => {
    if (controls.get(runId) !== control) return;
    stats.elapsedMs = previousElapsed + Math.round(performance.now() - started);
    dispatch({ type: "runPatch", runId, patch: { stats: { ...stats }, history: sealHistory(history) } });
  };
  const end = (event: "finish" | "fail") => {
    save();
    // Cancelada no meio: o evento não muda nada, a tabela não sai de "cancelled".
    if (alive(control)) dispatch({ type: "runEvent", runId, event });
    if (controls.get(runId) === control) controls.delete(runId);
  };

  try {
    if (!cfg.model) throw new Error("Escolha um modelo em Como as ações rodam.");
    await ensureLoaded(control, cfg);
    if (action) await ensureMcps(control, action);
    if (!alive(control)) return end("finish");
    if (action && history.length === 2) history = withInstructions(history, action);

    for (let turn = 0; turn < cfg.maxTurns; turn++) {
      const tools = action ? toolsForAction(action, store().get().installedMcps) : toolsForChat();
      const outcome = await streamTurn(control, cfg, history, tools.defs, forceText ? "none" : undefined);
      forceText = false;
      stats.turns += 1;
      stats.promptTokens += outcome.promptTokens ?? 0;
      stats.completionTokens += outcome.completionTokens ?? 0;
      stats.reasoningTokens += outcome.reasoningTokens ?? 0;
      stats.modelMs += outcome.elapsedMs;
      stats.generationMs += Math.max(1, outcome.elapsedMs - (outcome.ttftMs ?? 0));
      stats.firstTokenMs ??= outcome.ttftMs ?? undefined;
      if (outcome.cancelled || !alive(control)) return end("finish");

      const content = splitThink(outcome.content).content;
      history.push({
        role: "assistant",
        content,
        ...(outcome.toolCalls.length
          ? { tool_calls: outcome.toolCalls.map(c => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.arguments } })) }
          : {}),
      });

      if (!outcome.toolCalls.length) {
        if (!content.trim()) append(runId, { id: uid("agent"), kind: "agent", text: "Terminei, mas o modelo não escreveu uma resposta." });
        return end("finish");
      }
      // Mostrar botões de ações encerra a conversa: sem isso o modelo repete a sugestão a cada volta.
      const suggested = outcome.toolCalls.some(c => c.name === "suggest_actions");
      for (const call of outcome.toolCalls) {
        const route = tools.routes.get(call.name);
        let result: unknown;
        if (needsApproval(route) && !explained()) {
          result = deferChange(runId, call.name);
          forceText = true;
        } else {
          result = await executeTool(control, action, call, route, history);
        }
        history.push({ role: "tool", tool_call_id: call.id, content: typeof result === "string" ? result : JSON.stringify(result) });
        if (!alive(control)) return end("finish");
      }
      if (suggested && content.trim()) return end("finish");
      if (suggested) forceText = true;
      save();
    }
    append(runId, {
      id: uid("error"),
      kind: "error",
      title: `Parei depois de ${cfg.maxTurns} voltas`,
      detail: "O modelo continuou pedindo ferramentas sem chegar a uma resposta. Dá para aumentar o limite nas configurações da IA local ou tentar um modelo mais forte.",
    });
    end("finish");
  } catch (error) {
    if (alive(control)) append(runId, { id: uid("error"), kind: "error", title: "A IA local não conseguiu continuar", detail: errorText(error) });
    end("fail");
  }
}

const needsApproval = (route: Route | undefined) => route?.kind === "write" || (route?.kind === "mcp" && !route.readOnly);

async function ensureLoaded(control: Control, cfg: LocalConfig) {
  const runtime = localById.get(cfg.runtime)?.name ?? "programa de IA";
  const found = await probe(cfg.runtime, cfg.baseUrl);
  const model = found.models.find(m => m.id === cfg.model);
  if (!model) throw new Error(`O modelo ${cfg.modelName ?? cfg.model} não aparece mais no ${runtime}.`);
  if (model.loaded || !alive(control)) return;
  const stepId = uid("step");
  append(control.runId, { id: stepId, kind: "step", label: `Carregando ${cfg.modelName ?? cfg.model} na memória`, status: "running" });
  try {
    const loaded = await loadModel(cfg.runtime, cfg.baseUrl, model.id, cfg.contextLength);
    patch(control.runId, stepId, { status: "done", detail: loaded.loadTimeSeconds ? `${Math.round(loaded.loadTimeSeconds)} s` : undefined });
  } catch (error) {
    patch(control.runId, stepId, { status: "error" });
    throw error;
  }
}

const runtimeSpec = (mcp: Mcp) => ({ id: mcp.id, package: mcp.runtime!.package, args: mcp.runtime!.args, env: mcp.runtime!.env });

/** MCPs reais já instalados em outra sessão precisam ser iniciados de novo antes da primeira volta. */
async function ensureMcps(control: Control, action: Action) {
  const installed = store().get().installedMcps;
  for (const id of action.mcps) {
    const mcp = mcpById.get(id);
    if (!mcp?.runtime || !installed.includes(id) || liveMcps.has(id) || !alive(control)) continue;
    const stepId = uid("step");
    append(control.runId, { id: stepId, kind: "step", label: `Iniciando ${mcp.name}`, detail: installLine(mcp), status: "running" });
    try {
      const info = await mcpStart(runtimeSpec(mcp));
      liveMcps.set(id, info);
      patch(control.runId, stepId, { status: "done", detail: `${info.tools.length} ferramentas · ${(info.ms / 1000).toFixed(1)} s` });
    } catch (error) {
      patch(control.runId, stepId, { status: "error", detail: errorText(error) });
    }
  }
}

/** Junta as instruções que os MCPs reais mandam no handshake ao começo da conversa. */
function withInstructions(history: ChatMessage[], action: Action): ChatMessage[] {
  const notes = action.mcps
    .map(id => ({ mcp: mcpById.get(id), info: liveMcps.get(id) }))
    .filter(x => x.mcp && x.info?.instructions)
    .map(x => `Instruções do MCP ${x.mcp!.name}: ${x.info!.instructions}`);
  if (!notes.length || history[0]?.role !== "system") return history;
  return [{ role: "system", content: `${history[0].content}\n\n${notes.join("\n\n")}` }, ...history.slice(1)];
}

async function streamTurn(control: Control, cfg: LocalConfig, history: ChatMessage[], tools: ToolDef[], toolChoice?: "none"): Promise<ChatOutcome> {
  const runId = control.runId;
  let thinkingId: string | null = null;
  let thinkingStart = 0;
  let agentId: string | null = null;
  let reasoning = "";
  let content = "";

  const closeThinking = () => {
    if (!thinkingId) return;
    patch(runId, thinkingId, { status: "done", text: reasoning, ms: Math.round(performance.now() - thinkingStart) });
    thinkingId = null;
  };

  try {
    const outcome = await chat(
      { runId, runtime: cfg.runtime, baseUrl: cfg.baseUrl, model: cfg.model!, messages: history, tools, temperature: cfg.temperature, reasoning: cfg.reasoning, toolChoice },
      event => {
        if (!alive(control)) return;
        if (event.type === "reasoning") {
          reasoning += event.text;
          if (!cfg.showReasoning) return;
          if (!thinkingId) {
            thinkingId = uid("think");
            thinkingStart = performance.now();
            append(runId, { id: thinkingId, kind: "thinking", text: reasoning, status: "running" });
          } else {
            patch(runId, thinkingId, { text: reasoning });
          }
        } else if (event.type === "content") {
          closeThinking();
          content += event.text;
          const visible = splitThink(content).content;
          if (!visible) return;
          if (!agentId) {
            agentId = uid("agent");
            append(runId, { id: agentId, kind: "agent", text: visible, streaming: true });
          } else {
            patch(runId, agentId, { text: visible });
          }
        } else {
          closeThinking();
        }
      },
    );
    if (agentId) patch(runId, agentId, { text: splitThink(outcome.content).content || splitThink(content).content });
    return outcome;
  } finally {
    // Com ou sem erro, nada fica girando: o raciocínio fecha e o texto para de piscar.
    closeThinking();
    if (agentId) patch(runId, agentId, { streaming: false });
  }
}

async function executeTool(
  control: Control,
  action: Action | undefined,
  call: { id: string; name: string; arguments: string },
  route: Route | undefined,
  history: ChatMessage[],
): Promise<unknown> {
  const runId = control.runId;
  let args: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(call.arguments || "{}");
    if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
  } catch {
    return record(runId, call.name, args, "doable", { erro: "Os argumentos não são um JSON válido. Tente de novo." }, "error");
  }

  if (!route) return record(runId, call.name, args, "doable", { erro: `A ferramenta ${call.name} não existe. Use só as ferramentas oferecidas.` }, "error");

  switch (route.kind) {
    case "write": {
      const { title, detail } = approvalText(call.name, args);
      const approved = await askApproval(control, title, detail);
      if (!alive(control)) return { ok: false, motivo: "Cancelado." };
      const result = approved
        ? { ok: true, simulado: true, aviso: "Nesta versão o Doable não aplica mudanças de verdade. Nada foi alterado. Diga isso ao usuário." }
        : { ok: false, motivo: "A pessoa clicou em Não permitir no pedido de confirmação do Doable. Nada foi alterado. Diga isso com essas palavras e pergunte se ela quer outra coisa." };
      return record(runId, call.name, args, "sim", result, "done");
    }
    case "doable":
      return doableTool(control, action, call.name, args);
    case "secret": {
      const answer = await askInput(control, action?.sim.input?.kind === "secret" ? action.sim.input : passwordField);
      if (!alive(control)) return { ok: false, motivo: "Cancelado." };
      if (!answer) return record(runId, call.name, {}, "doable", { ok: false, motivo: "A pessoa fechou a caixa sem digitar a senha." }, "done", "Conferência de senha cancelada");
      const result =
        answer.count === undefined
          ? { ok: false, erro: answer.error ?? "Não deu para consultar agora." }
          : { ok: true, vezes_em_vazamentos: answer.count, aviso: "A senha não foi mostrada a você nem enviada. Explique o resultado sem pedir a senha." };
      return record(runId, call.name, {}, "doable", result, answer.count === undefined ? "error" : "done");
    }
    case "native": {
      const stepId = startStep(runId, call.name, args, "native");
      const t0 = performance.now();
      try {
        const result = annotateSelf(call.name, await nativeTool(call.name));
        finishStep(runId, stepId, call.name, args, "native", result, "done", t0);
        return result;
      } catch (error) {
        const result = { erro: errorText(error) };
        finishStep(runId, stepId, call.name, args, "native", result, "error", t0);
        return result;
      }
    }
    case "mcp":
      return realMcpTool(control, call.name, args, route, history);
    case "sim": {
      const stepId = startStep(runId, call.name, args, "sim");
      const t0 = performance.now();
      await new Promise(r => window.setTimeout(r, 450));
      const result = simulatedResult(call.name, action?.id ?? null);
      finishStep(runId, stepId, call.name, args, "sim", result, "done", t0);
      return result;
    }
  }
}

/** O texto exato da última prévia (`confirm`), para mostrar no pedido de confirmação da mudança. */
function lastConfirm(history: ChatMessage[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m.role !== "tool" || !m.content.includes("confirm")) continue;
    const found = /"confirm"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(m.content);
    if (!found) continue;
    try {
      return JSON.parse(`"${found[1]}"`) as string;
    } catch {
      return found[1];
    }
  }
  return null;
}

function mcpText(result: McpCallResult): string {
  const text = (result.content ?? [])
    .map(c => (c.type === "text" ? (c.text ?? "") : `[${c.type}]`))
    .join("\n")
    .trim();
  const out = text || (result.structuredContent !== undefined ? JSON.stringify(result.structuredContent) : "");
  return out.length > MAX_TOOL_TEXT ? `${out.slice(0, MAX_TOOL_TEXT)}\n[resultado cortado: ${out.length.toLocaleString("pt-BR")} caracteres no total]` : out;
}

async function realMcpTool(control: Control, name: string, args: Record<string, unknown>, route: Extract<Route, { kind: "mcp" }>, history: ChatMessage[]): Promise<unknown> {
  const runId = control.runId;
  const mcp = mcpById.get(route.mcpId);
  if (!route.readOnly) {
    const confirm = lastConfirm(history);
    const approved = await askApproval(control, `Permitir que o ${mcp?.name ?? "MCP"} faça uma mudança no seu computador?`, confirm ?? `Ferramenta ${name} com ${JSON.stringify(args)}.`);
    if (!alive(control)) return { ok: false, motivo: "Cancelado." };
    if (!approved) return record(runId, name, args, "mcp", { ok: false, motivo: "A pessoa clicou em Não permitir no pedido de confirmação do Doable. Nada foi alterado. Diga isso com essas palavras e pergunte se ela quer outra coisa." }, "done", `${route.label} (não permitido)`);
  }
  const stepId = uid("step");
  append(runId, { id: stepId, kind: "step", label: route.label, detail: name, status: "running", tool: { name, args, source: "mcp" } });
  const t0 = performance.now();
  try {
    const result = await mcpCall(route.mcpId, name, args);
    const text = mcpText(result);
    patch(runId, stepId, {
      status: result.isError ? "error" : "done",
      tool: { name, args, source: "mcp", result: parseMaybe(text), ms: Math.round(performance.now() - t0) } satisfies ToolTrace,
    });
    return text || (result.isError ? "Erro sem detalhes." : "Sem resultado.");
  } catch (error) {
    const failure = { erro: errorText(error) };
    patch(runId, stepId, { status: "error", tool: { name, args, source: "mcp", result: failure, ms: Math.round(performance.now() - t0) } satisfies ToolTrace });
    return failure;
  }
}

function parseMaybe(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Modelos locais tendem a pedir a mudança antes de explicar o que acharam (16 de 16 vezes no teste com o Qwen3.6).
 * O Doable recusa esse pedido e devolve a regra; com a volta seguinte sem ferramentas, 5 de 5 resumos saíram completos.
 */
function deferChange(runId: string, name: string): unknown {
  return record(
    runId,
    name,
    {},
    "doable",
    { ok: false, erro: "Antes de propor qualquer mudança, explique ao usuário o que encontrou: escreva agora o resumo com os números das ferramentas. A mudança pode ser oferecida depois, com a confirmação do usuário." },
    "done",
    "Pedi para explicar antes de propor uma mudança",
  );
}

/** Marca a própria IA local na lista de programas, para o agente não sugerir fechá-la. */
function annotateSelf(name: string, result: unknown): unknown {
  if (name !== "pc_overview" || !result || typeof result !== "object") return result;
  const data = result as { programas_que_mais_usam_memoria?: { programa: string; memoria_mb: number }[] };
  const self = /^(llama-server|lm studio|lms|ollama|ollama_llama_server)$/i;
  const list = data.programas_que_mais_usam_memoria ?? [];
  const mine = list.filter(p => self.test(p.programa));
  return {
    ...data,
    programas_que_mais_usam_memoria: list.filter(p => !self.test(p.programa)),
    ...(mine.length
      ? { ia_local_do_doable: { memoria_mb: mine.reduce((sum, p) => sum + p.memoria_mb, 0), observacao: "É o modelo que está rodando esta ação. Já está contado na memória em uso; não sugira fechar." } }
      : {}),
  };
}

async function doableTool(control: Control, action: Action | undefined, name: string, args: Record<string, unknown>): Promise<unknown> {
  const runId = control.runId;
  const installed = store().get().installedMcps;
  if (name === "mcp_list_installed") {
    const wanted = action?.mcps ?? [];
    return record(runId, name, args, "doable", { instalados: installed, necessarios_para_esta_acao: wanted, faltando: wanted.filter(id => !installed.includes(id)) }, "done");
  }
  if (name === "suggest_actions") {
    const ids = (Array.isArray(args.action_ids) ? args.action_ids : []).map(String).filter(id => actionById.has(id)).slice(0, 3);
    const shown = runOf(runId)?.messages.some(m => m.kind === "suggestions" && m.actionIds.join() === ids.join());
    if (ids.length && !shown) append(runId, { id: uid("sugg"), kind: "suggestions", actionIds: ids });
    return { ok: ids.length > 0, mostradas: ids, observacao: "Os botões já estão na tela. Escreva no máximo duas frases para o usuário e não chame mais ferramentas." };
  }

  // mcp_install
  const id = String(args.mcp_id ?? "");
  const mcp = mcpById.get(id);
  if (!mcp || !action?.mcps.includes(id)) {
    return record(runId, name, args, "doable", { erro: `MCP desconhecido. Opções: ${(action?.mcps ?? []).join(", ")}` }, "error");
  }
  if (installed.includes(id) && (!mcp.runtime || liveMcps.has(id))) {
    return record(runId, name, args, "doable", { ok: true, ja_estava_instalado: true, ferramentas: liveMcps.get(id)?.tools.map(t => t.name) ?? mcp.tools }, "done", `${mcp.name} já estava instalado`);
  }
  if (!mcp.verified && !installed.includes(id)) {
    const approved = await askApproval(
      control,
      `Instalar ${mcp.name}, um MCP da comunidade?`,
      `A Doable não revisou este código. Ele vai rodar no seu computador com as permissões desta ação (${installLine(mcp)}).`,
    );
    if (!alive(control)) return { ok: false, motivo: "Cancelado." };
    if (!approved) return record(runId, name, args, "doable", { ok: false, motivo: "O usuário não permitiu instalar este MCP." }, "done", `${mcp.name} não foi instalado`);
  }
  if (!mcp.runtime) {
    store().dispatch({ type: "mcpInstalled", id });
    return record(
      runId,
      name,
      args,
      "doable",
      { ok: true, instalado: id, ferramentas: mcp.tools, observacao: "As ferramentas ficam disponíveis na próxima volta." },
      "done",
      `Instalando ${mcp.name}${mcp.verified ? " (verificado pela Doable)" : ""}`,
      installLine(mcp),
    );
  }

  // MCP de verdade: o Rust roda o npx num cache só do Doable, faz o handshake e lista as ferramentas.
  const stepId = uid("step");
  append(runId, { id: stepId, kind: "step", label: `Instalando ${mcp.name}`, detail: installLine(mcp), status: "running", tool: { name, args, source: "mcp" } });
  const t0 = performance.now();
  try {
    const info = await mcpStart(runtimeSpec(mcp));
    liveMcps.set(id, info);
    store().dispatch({ type: "mcpInstalled", id });
    const result = {
      ok: true,
      instalado: id,
      servidor: [info.serverName, info.serverVersion].filter(Boolean).join(" "),
      ferramentas: info.tools.map(t => t.name),
      instrucoes: info.instructions ?? undefined,
      observacao: "As ferramentas ficam disponíveis na próxima volta.",
    };
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    patch(runId, stepId, {
      status: "done",
      label: `${mcp.name} instalado`,
      detail: `${info.tools.length} ferramentas · ${secs} s${info.firstRun ? " · primeira vez neste PC" : ""}`,
      tool: { name, args, source: "mcp", result, ms: Math.round(performance.now() - t0) } satisfies ToolTrace,
    });
    return result;
  } catch (error) {
    const failure = { ok: false, erro: errorText(error) };
    patch(runId, stepId, { status: "error", tool: { name, args, source: "mcp", result: failure } satisfies ToolTrace });
    return failure;
  }
}

function startStep(runId: string, name: string, args: Record<string, unknown>, source: ToolTrace["source"]): string {
  const id = uid("step");
  append(runId, { id, kind: "step", label: toolLabel(name), detail: name, status: "running", tool: { name, args, source } });
  return id;
}

function finishStep(runId: string, stepId: string, name: string, args: Record<string, unknown>, source: ToolTrace["source"], result: unknown, status: "done" | "error", t0: number) {
  patch(runId, stepId, { status, tool: { name, args, source, result, ms: Math.round(performance.now() - t0) } satisfies ToolTrace });
}

/** Registra de uma vez uma ferramenta que não precisa de passo em andamento. */
function record(runId: string, name: string, args: Record<string, unknown>, source: ToolTrace["source"], result: unknown, status: "done" | "error", label?: string, detail?: string) {
  append(runId, { id: uid("step"), kind: "step", label: label ?? toolLabel(name), detail: detail ?? name, status, tool: { name, args, source, result } });
  return result;
}

// ---------- Teste de ferramentas ----------

export interface ToolCheck {
  ok: boolean;
  ms: number;
  tokensPerSecond?: number;
  detail: string;
}

/** Um pedido curto com uma ferramenta falsa: o modelo serve para o Doable se chamar a ferramenta. */
export async function testTools(cfg: LocalConfig): Promise<ToolCheck> {
  if (!cfg.model) throw new Error("Escolha um modelo primeiro.");
  const found = await probe(cfg.runtime, cfg.baseUrl);
  const model = found.models.find(m => m.id === cfg.model);
  if (!model) throw new Error("O modelo escolhido não aparece mais na lista.");
  if (!model.loaded) await loadModel(cfg.runtime, cfg.baseUrl, model.id, cfg.contextLength);
  const tool: ToolDef = { type: "function", function: { name: "hora_atual", description: "Devolve a hora atual do computador.", parameters: { type: "object", properties: {}, required: [] } } };
  const out = await chat(
    {
      runId: uid("test"),
      runtime: cfg.runtime,
      baseUrl: cfg.baseUrl,
      model: model.id,
      messages: [{ role: "user", content: "Que horas são agora? Use a ferramenta." }],
      tools: [tool],
      temperature: 0.2,
      reasoning: cfg.reasoning,
    },
    () => undefined,
  );
  const ok = out.toolCalls.some(c => c.name === "hora_atual");
  const gen = out.elapsedMs - (out.ttftMs ?? 0);
  const tokensPerSecond = out.completionTokens && gen > 0 ? out.completionTokens / (gen / 1000) : undefined;
  return {
    ok,
    ms: out.elapsedMs,
    tokensPerSecond,
    detail: ok ? "O modelo chamou a ferramenta certa." : "O modelo respondeu sem chamar a ferramenta. Ele pode errar nas ações do Doable.",
  };
}
