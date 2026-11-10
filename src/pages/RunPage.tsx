import { useEffect, useRef } from "react";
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
import { isActive } from "@/state/runMachine";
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

  // Durante o streaming, acompanha o texto só se a pessoa já estiver perto do fim. Quem rola é o <main>, não a janela.
  useEffect(() => {
    if (!lastText) return;
    const scroller = end.current?.closest("main");
    if (!scroller) return;
    const nearBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 240;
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

  const active = isActive(run.status);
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
              <span>{metaLine(run.engine, run.via, run.costNote, run.stats).join(" · ")}</span>
            </div>
          </div>
          <div className={page.rowActions}>
            {active ? (
              <Button variant="secondary" onClick={() => dispatch({ type: "cancelRun", runId: run.id })}>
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
        {run.status === "running" && <TextShimmer>Trabalhando</TextShimmer>}
        {run.status === "waiting" && (
          <span className={styles.waiting}>{run.wait?.kind === "input" ? "Aguardando você preencher" : "Aguardando sua confirmação"}</span>
        )}
        {run.status === "cancelled" && <span className={styles.muted}>Você cancelou esta execução.</span>}
        {run.status === "interrupted" && <span className={styles.muted}>O app foi fechado durante esta execução.</span>}
      </div>

      <div className={styles.composer}>
        <ChatComposer
          placeholder={active ? "Aguarde o agente terminar" : run.status === "blocked" ? "Esta execução não começou" : "Peça mais alguma coisa"}
          allowAttachments={false}
          disabled={active || run.status === "blocked"}
          labels={{ send: "Enviar" }}
          onSend={draft => {
            const text = draft.text.trim();
            if (text) sendFollowUp(run.id, text);
          }}
        />
        <p className={styles.disclaimer}>{live ? "A IA pode cometer erros. Confira o que for importante." : "Demonstração: as respostas são simuladas."}</p>
      </div>
    </div>
  );
}

/** Quem executou e quanto levou, sem repetir o modo: na IA local basta o modelo. Execuções antigas guardavam "IA local · modelo". */
function metaLine(engine: string, via: string, costNote: string, stats?: RunStats): string[] {
  if (engine !== "local") return [via, costNote].filter(Boolean);
  const model = stats?.model ?? via.replace(/^IA local\s*·\s*/, "");
  const seconds = stats ? Math.round(stats.elapsedMs / 1000) : 0;
  const time = seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : seconds ? `${seconds} s` : "";
  return [model, time].filter(p => p && p !== "IA local");
}
