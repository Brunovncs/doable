import { useEffect, useRef } from "react";
import { cancelLive } from "@/agent/runner";
import { ArrowLeft } from "lucide-react";
import { RunStatusBadge } from "@/components/RunStatusBadge";
import { Transcript } from "@/components/Transcript";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useStore } from "@/state/context";
import type { RunStats } from "@/state/types";
import page from "./page.module.css";
import styles from "./RunPage.module.css";

export function RunPage({ id }: { id: string }) {
  const { state, dispatch } = useStore();
  const { runAction, sendFollowUp } = useCommands();
  const run = state.runs.find(r => r.id === id);
  const end = useRef<HTMLDivElement>(null);
  const count = run?.messages.length ?? 0;
  const lastText = run?.messages.at(-1)?.kind === "agent" ? (run.messages.at(-1) as { text: string }).text.length : 0;

  useEffect(() => {
    if (count > 1) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, run?.status]);

  // Durante o streaming, acompanha o texto só se a pessoa já estiver perto do fim da página.
  useEffect(() => {
    if (!lastText) return;
    const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 240;
    if (nearBottom) end.current?.scrollIntoView({ block: "end" });
  }, [lastText]);

  if (!run) {
    return (
      <EmptyState
        title="Execução não encontrada"
        description="Ela pode ter sido apagada do histórico."
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "history" })}>
            Ver histórico
          </Button>
        }
      />
    );
  }

  const active = run.status === "running" || run.status === "waiting";
  const live = run.engine === "local";

  return (
    <div className={styles.layout}>
      <div className={page.header}>
        <a className={page.back} href={href({ name: "history" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Histórico
        </a>
        <div className={page.headerRow}>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{run.title}</h1>
            <div className={styles.meta}>
              <RunStatusBadge status={run.status} />
              <span>{run.via}</span>
              <span aria-hidden="true">·</span>
              <span>{run.costNote}</span>
            </div>
            {run.stats && <StatsLine stats={run.stats} />}
          </div>
          <div className={page.rowActions}>
            {active ? (
              <Button variant="secondary" onClick={() => (live ? cancelLive(run.id) : dispatch({ type: "cancelRun", runId: run.id }))}>
                Cancelar
              </Button>
            ) : (
              run.actionId && (
                <>
                  <Button variant="ghost" onClick={() => navigate({ name: "action", id: run.actionId! })}>
                    Ver ação
                  </Button>
                  <Button variant="secondary" onClick={() => runAction(run.actionId!)}>
                    Executar de novo
                  </Button>
                </>
              )
            )}
          </div>
        </div>
      </div>

      <Transcript run={run} />

      <div ref={end} className={styles.status} aria-live="polite">
        {run.status === "running" && <TextShimmer>{live ? "O modelo está trabalhando no seu computador" : "O agente está trabalhando"}</TextShimmer>}
        {run.status === "waiting" && (
          <span className={styles.waiting}>{run.messages.some(m => m.kind === "input" && m.status === "pending") ? "Aguardando você preencher" : "Aguardando sua confirmação"}</span>
        )}
        {run.status === "cancelled" && <span className={styles.muted}>Você cancelou esta execução.</span>}
        {run.status === "interrupted" && <span className={styles.muted}>O app foi fechado durante esta execução.</span>}
      </div>

      <div className={styles.composer}>
        <ChatComposer
          placeholder={active ? "Aguarde o agente terminar" : run.status === "blocked" ? "Esta execução não começou" : "Pergunte ou peça mais alguma coisa"}
          allowAttachments={false}
          disabled={active || run.status === "blocked"}
          labels={{ send: "Enviar" }}
          onSend={draft => {
            const text = draft.text.trim();
            if (text) sendFollowUp(run.id, text);
          }}
        />
        <p className={styles.disclaimer}>
          {live
            ? "IA local: o modelo roda no seu computador. Ferramentas marcadas como simuladas usam dados de demonstração. Nada muda no seu computador sem você permitir."
            : "Demonstração: as respostas do agente são simuladas."}
        </p>
      </div>
    </div>
  );
}

function StatsLine({ stats }: { stats: RunStats }) {
  const tps = stats.generationMs > 0 ? stats.completionTokens / (stats.generationMs / 1000) : 0;
  const parts = [
    stats.model,
    `${stats.turns} ${stats.turns === 1 ? "volta" : "voltas"}`,
    `${(stats.promptTokens + stats.completionTokens).toLocaleString("pt-BR")} tokens`,
    tps ? `${tps.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} tokens/s` : null,
    stats.reasoningTokens ? `${stats.reasoningTokens.toLocaleString("pt-BR")} de raciocínio` : null,
    `${(stats.elapsedMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`,
  ].filter(Boolean);
  return <p className={styles.stats}>{parts.join(" · ")}</p>;
}