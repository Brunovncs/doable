import { memo, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bot, Brain, Check, ChevronDown, CircleAlert, CircleMinus, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { answerApproval, answerInput, type InputAnswer } from "@/agent/control";
import { argLabel } from "@/agent/tools";
import { InputView, VisualView } from "./blocks/Blocks";
import { mcpVisuals } from "@/agent/visuals/fromTools";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { navigate, type Route } from "@/lib/router";
import { Button } from "@/components/arc/button/button";
import { actionById, mcps } from "@/data/catalog";
import { locale, texts } from "@/i18n";
import { useCommands } from "@/state/commands";
import { useStoreSelector } from "@/state/context";
import { store } from "@/state/storeRef";
import type { LimitCta, Run, RunMessage, ToolTrace } from "@/state/types";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { ActionIcon } from "./ActionIcon";
import { Markdown } from "./Markdown";
import { PromptBlock } from "./PromptBlock";
import styles from "./Transcript.module.css";

const t = texts({
  en: {
    conversation: "Conversation with the agent",
    agent: "Agent",
    actionInstructions: "Action instructions",
    approvalRole: "confirmation request",
    allow: "Allow",
    allowSame: "Allow the next identical requests in this conversation",
    allowAll: "Allow everything in this conversation",
    deny: "Don't allow",
    sameHint: (label: string) => `Identical requests here: ${label}. Everything else still asks for your confirmation.`,
    allowed: "You allowed it",
    denied: "You didn't allow it",
    thinking: "Thinking",
    reasoning: "Reasoning",
    notAllowed: "(not allowed)",
    running: "In progress",
    failed: "Failed",
    stopped: "Interrupted",
    done: "Done",
    request: "What the model asked for",
    result: "What came back",
    addAndStart: "Adds it and starts",
  },
  "pt-BR": {
    conversation: "Conversa com o agente",
    agent: "Agente",
    actionInstructions: "Instruções da ação",
    approvalRole: "pedido de confirmação",
    allow: "Permitir",
    allowSame: "Permitir os próximos pedidos iguais nesta conversa",
    allowAll: "Permitir tudo nesta conversa",
    deny: "Não permitir",
    sameHint: (label: string) => `Pedidos iguais aqui: ${label}. O resto continua pedindo a sua confirmação.`,
    allowed: "Você permitiu",
    denied: "Você não permitiu",
    thinking: "Pensando",
    reasoning: "Raciocínio",
    notAllowed: "(não permitido)",
    running: "Em andamento",
    failed: "Falhou",
    stopped: "Interrompido",
    done: "Concluído",
    request: "Pedido do modelo",
    result: "O que voltou",
    addAndStart: "Adiciona e começa",
  },
  es: {
    conversation: "Conversación con el agente",
    agent: "Agente",
    actionInstructions: "Instrucciones de la acción",
    approvalRole: "solicitud de confirmación",
    allow: "Permitir",
    allowSame: "Permitir las próximas solicitudes iguales en esta conversación",
    allowAll: "Permitir todo en esta conversación",
    deny: "No permitir",
    sameHint: (label: string) => `Solicitudes iguales aquí: ${label}. Lo demás sigue pidiendo tu confirmación.`,
    allowed: "Lo permitiste",
    denied: "No lo permitiste",
    thinking: "Pensando",
    reasoning: "Razonamiento",
    notAllowed: "(no permitido)",
    running: "En curso",
    failed: "Falló",
    stopped: "Interrumpido",
    done: "Completado",
    request: "Lo que pidió el modelo",
    result: "Lo que volvió",
    addAndStart: "La agrega y empieza",
  },
});

/** O sufixo de um passo recusado, em qualquer idioma: a execução pode ter sido gravada em outro. */
const notAllowedSuffixes = ["(não permitido)", "(not allowed)", "(no permitido)"];

export function Transcript({ run }: { run: Run }) {
  return (
    <ol className={styles.list} aria-label={t().conversation}>
      {shown(run.messages).map(message => (
        <li key={message.id} className={styles.item} data-kind={message.kind}>
          <MessageView message={message} runId={run.id} />
        </li>
      ))}
    </ol>
  );
}

/**
 * Passos internos do OpenDoo que não dizem nada à pessoa: conferir a lista de MCPs e a recusa que obriga o modelo a
 * explicar antes de mudar algo (execuções antigas ainda guardam essa recusa como passo).
 */
const internal = (m: RunMessage) => m.kind === "step" && m.tool?.source === "opendoo" && (m.tool.name === "mcp_list_installed" || m.label.startsWith("Pedi para explicar"));

/** O começo de uma narração de passo: "Vou...", "Agora vou...", "Deixa eu...", "Primeiro, vou...", "Now let me...", "Ahora voy a...". */
const narrationStart =
  /^(?:(?:agora|primeiro|antes|depois|em seguida|então|certo|ok|beleza|perfeito|ótimo|now|first|next|then|okay|alright|great|ahora|primero|luego|después|entonces|bien|vale|perfecto|genial)[,!.]?\s+)?(?:vou|irei|deixa eu|deixe-me|deixe eu|vamos|estou indo|let me|let's|i'll|i will|i'm going to|voy a|déjame)\b/i;

const isNarration = (text: string) => {
  const line = text.trim();
  return line.length < 180 && !line.includes("\n") && narrationStart.test(line);
};

/**
 * Some também a frase curta que o modelo escreve logo antes de chamar uma ferramenta ("Agora vou montar o plano:"):
 * o passo já aparece na tela, e modelos locais narram mesmo com a instrução de não narrar. Só some o que tem cara de
 * narração; uma resposta curta de verdade ("Não achei nenhum duplicado") fica, e a última mensagem sempre fica.
 */
function shown(messages: RunMessage[]): RunMessage[] {
  const kept = messages.filter(m => !internal(m));
  return kept.filter((m, i) => !(m.kind === "agent" && !m.streaming && i < kept.length - 1 && kept[i + 1]?.kind === "step" && isNarration(m.text)));
}

/** Memorizada: durante o streaming só a última mensagem muda, e as anteriores (Markdown, blocos) não renderizam de novo. */
const MessageView = memo(function MessageView({ message, runId }: { message: RunMessage; runId: string }) {
  switch (message.kind) {
    case "prompt":
      return <PromptView text={message.text} />;
    case "user":
      return <p className={styles.user}>{message.text}</p>;
    case "agent":
      return (
        <div className={styles.agent}>
          <Bot size={20} strokeWidth={1.75} className={styles.agentIcon} aria-label={t().agent} />
          <div className={styles.agentText} data-streaming={message.streaming || undefined}>
            <Markdown text={message.text} />
          </div>
        </div>
      );
    case "thinking":
      return <ThinkingView message={message} />;
    case "step":
      return <StepView message={message} />;
    case "error":
      return (
        <div className={styles.limit}>
          <Alert tone="danger" title={message.title}>
            {message.detail}
          </Alert>
        </div>
      );
    case "approval":
      return <ApprovalView message={message} runId={runId} />;
    case "input":
      return <InputMessageView message={message} runId={runId} />;
    case "visual":
      return <VisualView visual={message.visual} />;
    case "suggestions":
      return <SuggestionsView actionIds={message.actionIds} />;
    case "limit":
      return (
        <div className={styles.limit}>
          <Alert tone="warning" title={message.title}>
            {message.detail}
          </Alert>
          <div>
            <Button onClick={() => navigate(ctaRoute[message.cta])}>{message.ctaLabel}</Button>
          </div>
        </div>
      );
  }
});

/** Para onde leva o botão de um aviso de limite: conectar uma IA, ou as configurações. */
const ctaRoute: Record<LimitCta, Route> = { connect: { name: "connect" }, settings: { name: "settings" } };

function PromptView({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.prompt}>
      <button type="button" className={styles.promptToggle} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <span className={styles.promptTitle}>{t().actionInstructions}</span>
        <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && <PromptBlock text={text} />}
    </div>
  );
}

/** A pessoa está escrevendo em algum campo: um cartão novo não tira o cursor de lá. */
function typingElsewhere(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return false;
  return el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit"].includes(el.type));
}

function ApprovalView({ message, runId }: { message: Extract<RunMessage, { kind: "approval" }>; runId: string }) {
  const resolve = (approved: boolean, remember?: "all" | "same") => answerApproval(runId, approved, remember);
  const ref = useRef<HTMLElement>(null);
  const titleId = useId();
  const detailId = useId();
  const pending = message.status === "pending";
  const s = t();
  // O foco vai para o cartão inteiro, não para o "Permitir": um Enter perdido não pode virar um sim.
  useEffect(() => {
    if (pending && !typingElsewhere()) ref.current?.focus();
  }, [pending]);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className={styles.approval}
      data-status={message.status}
      role="group"
      aria-roledescription={s.approvalRole}
      aria-labelledby={titleId}
      aria-describedby={detailId}
    >
      <div className={styles.approvalHead}>
        <ShieldCheck size={20} strokeWidth={1.75} className={styles.approvalIcon} aria-hidden="true" />
        <div className={styles.approvalText}>
          <h3 id={titleId} className={styles.approvalTitle}>
            {message.title}
          </h3>
          <p id={detailId} className={styles.approvalDetail}>
            {message.detail}
          </p>
        </div>
      </div>
      {message.items && message.items.length > 0 && (
        <ul className={styles.approvalItems}>
          {message.items.map(item => (
            <li key={item.label} className={styles.approvalItem}>
              <span>{item.label}</span>
              {item.meta && <span className={styles.approvalMeta}>{item.meta}</span>}
            </li>
          ))}
        </ul>
      )}
      {pending ? (
        <div className={styles.approvalFoot}>
          <div className={styles.approvalActions}>
            <Button onClick={() => resolve(true)}>{s.allow}</Button>
            {message.same && (
              <Button variant="secondary" onClick={() => resolve(true, "same")}>
                {s.allowSame}
              </Button>
            )}
            {message.allowAll && (
              <Button variant="secondary" onClick={() => resolve(true, "all")}>
                {s.allowAll}
              </Button>
            )}
            <Button variant="secondary" onClick={() => resolve(false)}>
              {s.deny}
            </Button>
          </div>
          {message.same && <p className={styles.approvalHint}>{s.sameHint(message.same.label)}</p>}
        </div>
      ) : (
        <div>
          <Badge tone={message.status === "approved" ? "success" : "neutral"} size="sm" icon={message.status === "approved" ? <Check size={12} strokeWidth={2} /> : <X size={12} strokeWidth={2} />}>
            {message.status === "approved" ? s.allowed : s.denied}
          </Badge>
        </div>
      )}
    </section>
  );
}

function InputMessageView({ message, runId }: { message: Extract<RunMessage, { kind: "input" }>; runId: string }) {
  return <InputView message={message} onAnswer={(value: InputAnswer | null) => answerInput(runId, value)} />;
}

function ThinkingView({ message }: { message: Extract<RunMessage, { kind: "thinking" }> }) {
  const [open, setOpen] = useState(false);
  const running = message.status === "running";
  const seconds = message.ms ? `${(message.ms / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 })} s` : null;
  return (
    <div className={styles.thinking}>
      <button type="button" className={styles.thinkingToggle} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Brain size={16} strokeWidth={1.75} className={styles.thinkingIcon} aria-hidden="true" />
        {running ? <TextShimmer>{t().thinking}</TextShimmer> : <span>{t().reasoning}{seconds ? ` · ${seconds}` : ""}</span>}
        <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && <p className={styles.thinkingText}>{message.text}</p>}
    </div>
  );
}

/**
 * Os blocos de um passo: refeitos do resultado guardado (acompanham melhorias no desenho) ou os salvos. Um resultado
 * grande é guardado cortado, vira texto e não rende nada de novo: aí valem os blocos montados do resultado inteiro.
 */
function stepVisuals(tool: ToolTrace) {
  // Execuções de antes de `mcpId` só tinham MCPs do npm com resultado guardado.
  const owner = tool.mcpId ?? mcps.find(m => m.runtime.kind === "npm" && m.tools.includes(tool.name))?.id;
  if (tool.source === "mcp" && owner && tool.result !== undefined && typeof tool.result !== "number") {
    const redrawn = mcpVisuals(owner, tool.name, tool.result);
    if (redrawn.length) return redrawn;
  }
  return tool.visuals ?? [];
}

/** Execuções antigas guardaram o título em inglês que o MCP anuncia; o rótulo traduzido do catálogo vale mais. */
function stepLabel(label: string, tool?: ToolTrace): string {
  if (tool?.source !== "mcp") return label;
  const known = argLabel(tool.name, tool.args) ?? mcps.find(m => m.labels?.[tool.name])?.labels?.[tool.name];
  if (!known || label.startsWith(known)) return label;
  return notAllowedSuffixes.some(suffix => label.endsWith(suffix)) ? `${known} ${t().notAllowed}` : known;
}

function StepView({ message }: { message: Extract<RunMessage, { kind: "step" }> }) {
  const [open, setOpen] = useState(false);
  const tool = message.tool;
  const s = t();
  const icon =
    message.status === "running" ? (
      <LoaderCircle size={16} strokeWidth={1.75} className={styles.spinner} aria-label={s.running} />
    ) : message.status === "error" ? (
      <CircleAlert size={16} strokeWidth={1.75} className={styles.failed} aria-label={s.failed} />
    ) : message.status === "stopped" ? (
      <CircleMinus size={16} strokeWidth={1.75} className={styles.stopped} aria-label={s.stopped} />
    ) : (
      <Check size={16} strokeWidth={2} className={styles.done} aria-label={s.done} />
    );
  if (!tool) {
    return (
      <div className={styles.step} data-status={message.status}>
        {icon}
        <span className={styles.stepLabel}>{message.label}</span>
        {message.detail && <span className={styles.stepMs}>{message.detail}</span>}
      </div>
    );
  }
  const hasArgs = Boolean(tool.args && typeof tool.args === "object" && Object.keys(tool.args).length > 0);
  const visuals = message.status === "done" ? stepVisuals(tool) : message.status === "error" ? (tool.visuals ?? []) : [];
  return (
    <div className={styles.toolBlock}>
      <ToolStepRow message={message} tool={tool} icon={icon} hasArgs={hasArgs} open={open} setOpen={setOpen} />
      {visuals.map((visual, i) => (
        <VisualView key={i} visual={visual} />
      ))}
    </div>
  );
}

function ToolStepRow({
  message,
  tool,
  icon,
  hasArgs,
  open,
  setOpen,
}: {
  message: Extract<RunMessage, { kind: "step" }>;
  tool: ToolTrace;
  icon: ReactNode;
  hasArgs: boolean;
  open: boolean;
  setOpen: (fn: (v: boolean) => boolean) => void;
}) {
  return (
    <div className={styles.toolStep}>
      <button type="button" className={styles.step} data-status={message.status} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        {icon}
        <span className={styles.stepLabel}>{stepLabel(message.label, tool)}</span>
        {tool.ms !== undefined && tool.ms >= 2000 && <span className={styles.stepMs}>{`${Math.round(tool.ms / 1000).toLocaleString(locale())} s`}</span>}
        <ChevronDown size={14} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && (
        <div className={styles.toolDetail}>
          <p className={styles.toolName}>{tool.name}</p>
          {hasArgs && <JsonBox title={t().request} value={tool.args} />}
          {tool.result !== undefined && <JsonBox title={t().result} value={tool.result} />}
        </div>
      )}
    </div>
  );
}

const clip = (text: string) => (text.length > 6000 ? `${text.slice(0, 6000)}\n...` : text);

function JsonBox({ title, value }: { title: string; value: unknown }) {
  return (
    <figure className={styles.json}>
      <figcaption className={styles.jsonTitle}>{title}</figcaption>
      <pre className={styles.jsonBody}>{clip(JSON.stringify(value, null, 2))}</pre>
    </figure>
  );
}

function SuggestionsView({ actionIds }: { actionIds: string[] }) {
  const { runAction } = useCommands();
  const installedIds = useStoreSelector(s => s.installed);
  return (
    <div className={styles.suggestions}>
      {actionIds.map(id => {
        const action = actionById.get(id);
        if (!action || installedIds[id]?.enabled === false) return null;
        const installed = Boolean(installedIds[id]);
        return (
          <button
            key={id}
            type="button"
            className={styles.suggestion}
            onClick={() => {
              if (!installed) store().dispatch({ type: "install", ids: [id] });
              runAction(id);
            }}
          >
            <ActionIcon name={action.icon} className={styles.suggestionIcon} />
            <span className={styles.suggestionText}>
              <span className={styles.suggestionName}>{action.name}</span>
              <span className={styles.suggestionSummary}>{installed ? action.summary : t().addAndStart}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
