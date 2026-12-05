import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { RunStatusBadge } from "@/components/RunStatusBadge";
import { ModelPicker } from "@/components/agents/ModelPicker";
import { Transcript } from "@/components/Transcript";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { formatUsd } from "@/lib/format";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import { isActive } from "@/state/runMachine";
import type { RunStats } from "@/state/types";
import page from "./page.module.css";
import styles from "./RunPage.module.css";

export function RunPage({ id }: { id: string }) {
  const run = useStoreSelector(s => s.runs.find(r => r.id === id));
  const dispatch = useDispatch();
  const { runAction, sendFollowUp } = useCommands();
  const end = useRef<HTMLDivElement>(null);
  const count = run?.messages.length ?? 0;
  const lastText = run?.messages.at(-1)?.kind === "agent" ? (run.messages.at(-1) as { text: string }).text.length : 0;
  const lastKind = run?.messages.at(-1)?.kind;
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  // A posição de antes da mensagem nova chegar: depois de desenhada, ela mesma afasta a tela do fim.
  const away = useRef(false);

  // Quem rola é o <main>, não a janela. Longe do fim, aparece o botão de voltar para ele.
  useEffect(() => {
    const scroller = end.current?.closest("main");
    if (!scroller) return;
    const update = () => {
      away.current = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 240;
      setAwayFromEnd(away.current);
    };
    scroller.addEventListener("scroll", update, { passive: true });
    // Uma conversa longa aberta pelo histórico começa no topo, sem rolar: confere já no primeiro quadro.
    const first = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(first);
      scroller.removeEventListener("scroll", update);
    };
  }, [id]);

  // Abre no fim, onde está a última resposta. Espera um quadro: a Shell volta o <main> ao topo a cada troca de página.
  useEffect(() => {
    const frame = requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end" }));
    return () => cancelAnimationFrame(frame);
  }, [id]);

  // Um passo novo só leva ao fim quem já estava perto dele: quem subiu para ler fica onde está, com o botão de voltar.
  // O que a própria pessoa enviou sempre leva ao fim.
  useEffect(() => {
    if (count > 1 && (lastKind === "user" || !away.current)) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, lastKind, run?.status]);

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
        title="Conversa não encontrada"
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
                    Começar de novo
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
        {run.status === "cancelled" && <span className={styles.muted}>Você cancelou esta conversa.</span>}
        {run.status === "interrupted" && <span className={styles.muted}>O app foi fechado durante esta conversa.</span>}
      </div>

      <div className={styles.composer}>
        <button
          type="button"
          className={styles.jump}
          data-hidden={!awayFromEnd}
          tabIndex={awayFromEnd ? 0 : -1}
          aria-hidden={!awayFromEnd}
          aria-label="Ir para o fim da conversa"
          onClick={() => end.current?.scrollIntoView({ block: "end", behavior: "smooth" })}
        >
          <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <ChatComposer
          placeholder={run.status === "waiting" ? "Responda o pedido acima" : active ? "Aguarde a IA terminar" : run.status === "blocked" ? "Esta conversa não começou" : "Peça mais alguma coisa"}
          allowAttachments={false}
          disabled={active || run.status === "blocked"}
          labels={{ send: "Enviar" }}
          onSend={draft => {
            const text = draft.text.trim();
            if (text) sendFollowUp(run.id, text);
          }}
        />
        <div className={styles.footer}>
          {run.engine === "agent" && (
            // Vale para as próximas mensagens desta conversa. Fica travado enquanto o agente trabalha: a execução em andamento guarda a própria cópia do estado.
            <ModelPicker
              agent={run.agent.id}
              value={run.agent.model}
              disabled={active || run.status === "blocked"}
              onChange={model => dispatch({ type: "runPatch", runId: run.id, patch: { agent: { ...run.agent, model } } })}
            />
          )}
          <p className={styles.disclaimer}>A IA pode cometer erros. Confira o que for importante.</p>
        </div>
      </div>
    </div>
  );
}

/**
 * Quem executou, quanto levou e, na nuvem, quanto custou. Na IA local basta o modelo; execuções antigas guardavam
 * "IA local · modelo".
 */
function metaLine(engine: string, via: string, costNote: string, stats?: RunStats): string[] {
  if (engine === "agent") return [via, duration(stats)].filter(Boolean);
  if (engine === "cloud") return [via, duration(stats), stats?.costUsd ? formatUsd(stats.costUsd) : costNote].filter(Boolean);
  const model = stats?.model ?? via.replace(/^IA local\s*·\s*/, "");
  return [model, duration(stats)].filter(p => p && p !== "IA local");
}

function duration(stats?: RunStats): string {
  const seconds = stats ? Math.round(stats.elapsedMs / 1000) : 0;
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : seconds ? `${seconds} s` : "";
}
