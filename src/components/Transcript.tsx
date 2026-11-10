import { useState, type ReactNode } from "react";
import { Bot, Brain, Check, ChevronDown, CircleAlert, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { answerApproval, answerInput, type InputAnswer } from "@/agent/runner";
import { argLabel } from "@/agent/tools";
import { passwordEvents } from "@/sim/script";
import { InputView, VisualView } from "./blocks/Blocks";
import { mcpVisuals, visualsFromTool } from "./blocks/fromTools";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { navigate } from "@/lib/router";
import { Button } from "@/components/arc/button/button";
import { CodeBlock } from "@/components/arc/code-block/code-block";
import { actionById, mcps } from "@/data/catalog";
import { useCommands } from "@/state/commands";
import { useStore } from "@/state/context";
import type { Run, RunMessage, ToolTrace } from "@/state/types";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { ActionIcon } from "./ActionIcon";
import { Markdown } from "./Markdown";
import styles from "./Transcript.module.css";

export function Transcript({ run }: { run: Run }) {
  return (
    <ol className={styles.list} aria-label="Conversa com o agente">
      {shown(run.messages).map(message => (
        <li key={message.id} className={styles.item} data-kind={message.kind}>
          <MessageView message={message} runId={run.id} live={run.engine === "local"} />
        </li>
      ))}
    </ol>
  );
}

/**
 * Passos internos do Doable que não dizem nada à pessoa: conferir a lista de MCPs e a recusa que obriga o modelo a
 * explicar antes de mudar algo (execuções antigas ainda guardam essa recusa como passo).
 */
const internal = (m: RunMessage) => m.kind === "step" && m.tool?.source === "doable" && (m.tool.name === "mcp_list_installed" || m.label.startsWith("Pedi para explicar"));

/**
 * Some também a frase curta que o modelo escreve logo antes de chamar uma ferramenta ("Agora vou montar o plano"):
 * o passo já aparece na tela, e modelos locais narram mesmo com a instrução de não narrar.
 */
function shown(messages: RunMessage[]): RunMessage[] {
  const kept = messages.filter(m => !internal(m));
  return kept.filter((m, i) => !(m.kind === "agent" && !m.streaming && m.text.trim().length < 180 && !m.text.includes("\n") && kept[i + 1]?.kind === "step"));
}

function MessageView({ message, runId, live }: { message: RunMessage; runId: string; live: boolean }) {
  switch (message.kind) {
    case "prompt":
      return <PromptView text={message.text} />;
    case "user":
      return <p className={styles.user}>{message.text}</p>;
    case "agent":
      return (
        <div className={styles.agent}>
          <Bot size={20} strokeWidth={1.75} className={styles.agentIcon} aria-label="Agente" />
          <div className={styles.agentText} data-streaming={message.streaming || undefined}>
            {live ? <Markdown text={message.text} /> : <p>{message.text}</p>}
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
      return <ApprovalView message={message} runId={runId} live={live} />;
    case "input":
      return <InputMessageView message={message} runId={runId} live={live} />;
    case "visual":
      return <VisualView visual={message.visual} />;
    case "result":
      return (
        <section className={styles.result} aria-label={message.title}>
          <h3 className={styles.resultTitle}>{message.title}</h3>
          <dl className={styles.resultList}>
            {message.items.map(item => (
              <div key={item.label} className={styles.resultTile}>
                <dt>{item.label}</dt>
                <dd className={styles.resultValue} data-tone={item.tone ?? "neutral"}>
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      );
    case "suggestions":
      return <SuggestionsView actionIds={message.actionIds} />;
    case "limit":
      return (
        <div className={styles.limit}>
          <Alert tone="warning" title={message.title}>
            {message.detail}
          </Alert>
          <div>
            <Button onClick={() => navigate(message.cta === "plans" ? { name: "plans" } : { name: "connect" })}>{message.ctaLabel}</Button>
          </div>
        </div>
      );
  }
}

function PromptView({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.prompt}>
      <button type="button" className={styles.promptToggle} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <span className={styles.promptTitle}>Prompt da ação</span>
        <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && <CodeBlock code={text} filename="prompt.md" language="markdown" />}
    </div>
  );
}

function ApprovalView({ message, runId, live }: { message: Extract<RunMessage, { kind: "approval" }>; runId: string; live: boolean }) {
  const { dispatch } = useStore();
  const resolve = (approved: boolean) => (live ? answerApproval(runId, approved) : dispatch({ type: "resolveApproval", runId, approved }));
  return (
    <section className={styles.approval} data-status={message.status} aria-label="Pedido de confirmação">
      <div className={styles.approvalHead}>
        <ShieldCheck size={20} strokeWidth={1.75} className={styles.approvalIcon} aria-hidden="true" />
        <div className={styles.approvalText}>
          <h3 className={styles.approvalTitle}>{message.title}</h3>
          <p className={styles.approvalDetail}>{message.detail}</p>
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
      {message.status === "pending" ? (
        <div className={styles.approvalActions}>
          <Button onClick={() => resolve(true)}>Permitir</Button>
          <Button variant="secondary" onClick={() => resolve(false)}>
            Não permitir
          </Button>
        </div>
      ) : (
        <div>
          <Badge tone={message.status === "approved" ? "success" : "neutral"} size="sm" icon={message.status === "approved" ? <Check size={12} strokeWidth={2} /> : <X size={12} strokeWidth={2} />}>
            {message.status === "approved" ? "Você permitiu" : "Você não permitiu"}
          </Badge>
        </div>
      )}
    </section>
  );
}

function InputMessageView({ message, runId, live }: { message: Extract<RunMessage, { kind: "input" }>; runId: string; live: boolean }) {
  const { dispatch } = useStore();
  const answer = (value: InputAnswer | null) => {
    if (live) return answerInput(runId, value);
    if (!value) return dispatch({ type: "resolveInput", runId, cancelled: true });
    // Na demonstração, o fim da ação de senha vem da consulta real.
    const extra = message.field.kind === "secret" && value.count !== undefined ? passwordEvents(value.count) : undefined;
    dispatch({ type: "resolveInput", runId, shown: value.shown, outcome: value.outcome, extra });
  };
  return <InputView message={message} onAnswer={answer} />;
}

function ThinkingView({ message }: { message: Extract<RunMessage, { kind: "thinking" }> }) {
  const [open, setOpen] = useState(false);
  const running = message.status === "running";
  const seconds = message.ms ? `${(message.ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s` : null;
  return (
    <div className={styles.thinking}>
      <button type="button" className={styles.thinkingToggle} aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <Brain size={16} strokeWidth={1.75} className={styles.thinkingIcon} aria-hidden="true" />
        {running ? <TextShimmer>Pensando</TextShimmer> : <span>Raciocínio{seconds ? ` · ${seconds}` : ""}</span>}
        <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && <p className={styles.thinkingText}>{message.text}</p>}
    </div>
  );
}

/** Resultado que só existe para o Doable desenhar: um MCP real guarda os blocos; execuções antigas não guardavam. */
function stepVisuals(tool: ToolTrace) {
  if (tool.source === "native") return visualsFromTool(tool.name, tool.result);
  // Com o resultado inteiro guardado, os blocos saem dele (e acompanham melhorias no desenho); cortado, valem os salvos.
  const owner = tool.source === "mcp" && tool.result !== undefined && typeof tool.result !== "number" ? mcps.find(m => m.runtime && m.tools.includes(tool.name)) : undefined;
  if (owner) return mcpVisuals(owner.id, tool.name, tool.result);
  return tool.visuals ?? [];
}

/** Execuções antigas guardaram o título em inglês que o MCP anuncia; o rótulo em português do catálogo vale mais. */
function stepLabel(label: string, tool?: ToolTrace): string {
  if (tool?.source !== "mcp") return label;
  const pt = argLabel(tool.name, tool.args) ?? mcps.find(m => m.labels?.[tool.name])?.labels?.[tool.name];
  if (!pt || label.startsWith(pt)) return label;
  return label.endsWith("(não permitido)") ? `${pt} (não permitido)` : pt;
}

function StepView({ message }: { message: Extract<RunMessage, { kind: "step" }> }) {
  const [open, setOpen] = useState(false);
  const tool = message.tool;
  const icon =
    message.status === "running" ? (
      <LoaderCircle size={16} strokeWidth={1.75} className={styles.spinner} aria-label="Em andamento" />
    ) : message.status === "error" ? (
      <CircleAlert size={16} strokeWidth={1.75} className={styles.failed} aria-label="Falhou" />
    ) : (
      <Check size={16} strokeWidth={2} className={styles.done} aria-label="Concluído" />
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
        {tool.source === "sim" && (
          <Badge size="sm" tone="warning">
            Demonstração
          </Badge>
        )}
        {tool.ms !== undefined && tool.ms >= 2000 && <span className={styles.stepMs}>{`${Math.round(tool.ms / 1000).toLocaleString("pt-BR")} s`}</span>}
        <ChevronDown size={14} strokeWidth={1.75} className={styles.chevron} data-open={open} aria-hidden="true" />
      </button>
      {open && (
        <div className={styles.toolDetail}>
          <p className={styles.toolName}>{tool.name}</p>
          {hasArgs && <JsonBox title="Pedido do modelo" value={tool.args} />}
          {tool.result !== undefined && <JsonBox title="O que voltou" value={tool.result} />}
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
  const { state, dispatch } = useStore();
  return (
    <div className={styles.suggestions}>
      {actionIds.map(id => {
        const action = actionById.get(id);
        if (!action) return null;
        const installed = Boolean(state.installed[id]);
        return (
          <button
            key={id}
            type="button"
            className={styles.suggestion}
            onClick={() => {
              if (!installed) dispatch({ type: "install", ids: [id] });
              runAction(id);
            }}
          >
            <ActionIcon name={action.icon} className={styles.suggestionIcon} />
            <span className={styles.suggestionText}>
              <span className={styles.suggestionName}>{action.name}</span>
              <span className={styles.suggestionSummary}>{installed ? action.summary : "Instala e executa"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
