import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { RunStatusBadge } from "@/components/RunStatusBadge";
import { ModelPicker } from "@/components/agents/ModelPicker";
import { Transcript } from "@/components/Transcript";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { texts } from "@/i18n";
import { formatUsd } from "@/lib/format";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import { isActive } from "@/state/runMachine";
import type { RunStats } from "@/state/types";
import page from "./page.module.css";
import styles from "./RunPage.module.css";

const t = texts({
  en: {
    notFound: "Conversation not found",
    notFoundDetail: "It may have been deleted from the history.",
    seeHistory: "See history",
    history: "History",
    cancel: "Cancel",
    seeAction: "See action",
    startAgain: "Start again",
    working: "Working",
    waitingInput: "Waiting for you to fill in",
    waitingApproval: "Waiting for your OK",
    cancelled: "You cancelled this conversation.",
    interrupted: "The app was closed during this conversation.",
    jumpToEnd: "Go to the end of the conversation",
    answerAbove: "Answer the request above",
    waitAi: "Wait for the AI to finish",
    notStarted: "This conversation didn't start",
    askMore: "Ask for something else",
    send: "Send",
    disclaimer: "AI can make mistakes. Double-check anything important.",
  },
  "pt-BR": {
    notFound: "Conversa não encontrada",
    notFoundDetail: "Ela pode ter sido apagada do histórico.",
    seeHistory: "Ver histórico",
    history: "Histórico",
    cancel: "Cancelar",
    seeAction: "Ver ação",
    startAgain: "Começar de novo",
    working: "Trabalhando",
    waitingInput: "Aguardando você preencher",
    waitingApproval: "Aguardando sua confirmação",
    cancelled: "Você cancelou esta conversa.",
    interrupted: "O app foi fechado durante esta conversa.",
    jumpToEnd: "Ir para o fim da conversa",
    answerAbove: "Responda o pedido acima",
    waitAi: "Aguarde a IA terminar",
    notStarted: "Esta conversa não começou",
    askMore: "Peça mais alguma coisa",
    send: "Enviar",
    disclaimer: "A IA pode cometer erros. Confira o que for importante.",
  },
  es: {
    notFound: "No se encontró la conversación",
    notFoundDetail: "Puede que la hayan borrado del historial.",
    seeHistory: "Ver historial",
    history: "Historial",
    cancel: "Cancelar",
    seeAction: "Ver acción",
    startAgain: "Empezar de nuevo",
    working: "Trabajando",
    waitingInput: "Esperando que completes",
    waitingApproval: "Esperando tu confirmación",
    cancelled: "Cancelaste esta conversación.",
    interrupted: "La app se cerró durante esta conversación.",
    jumpToEnd: "Ir al final de la conversación",
    answerAbove: "Responde la solicitud de arriba",
    waitAi: "Espera a que la IA termine",
    notStarted: "Esta conversación no empezó",
    askMore: "Pide algo más",
    send: "Enviar",
    disclaimer: "La IA puede cometer errores. Revisa lo que sea importante.",
  },
});

/** Como a IA local aparece em `via`, em cada idioma (execuções antigas guardavam "IA local · modelo"). */
const localLabels = ["IA local", "Local AI"];
const localPrefix = /^(IA local|Local AI)\s*·\s*/;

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
  const s = t();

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
        title={s.notFound}
        description={s.notFoundDetail}
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "history" })}>
            {s.seeHistory}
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
          {s.history}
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
                {s.cancel}
              </Button>
            ) : (
              run.actionId && (
                <>
                  <Button variant="ghost" onClick={() => navigate({ name: "action", id: run.actionId! })}>
                    {s.seeAction}
                  </Button>
                  <Button variant="secondary" onClick={() => runAction(run.actionId!)}>
                    {s.startAgain}
                  </Button>
                </>
              )
            )}
          </div>
        </div>
      </div>

      <Transcript run={run} />

      <div ref={end} className={styles.status} aria-live="polite">
        {run.status === "running" && <TextShimmer>{s.working}</TextShimmer>}
        {run.status === "waiting" && (
          <span className={styles.waiting}>{run.wait?.kind === "input" ? s.waitingInput : s.waitingApproval}</span>
        )}
        {run.status === "cancelled" && <span className={styles.muted}>{s.cancelled}</span>}
        {run.status === "interrupted" && <span className={styles.muted}>{s.interrupted}</span>}
      </div>

      <div className={styles.composer}>
        <button
          type="button"
          className={styles.jump}
          data-hidden={!awayFromEnd}
          tabIndex={awayFromEnd ? 0 : -1}
          aria-hidden={!awayFromEnd}
          aria-label={s.jumpToEnd}
          onClick={() => end.current?.scrollIntoView({ block: "end", behavior: "smooth" })}
        >
          <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <ChatComposer
          placeholder={run.status === "waiting" ? s.answerAbove : active ? s.waitAi : run.status === "blocked" ? s.notStarted : s.askMore}
          allowAttachments={false}
          disabled={active || run.status === "blocked"}
          labels={{ send: s.send }}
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
          <p className={styles.disclaimer}>{s.disclaimer}</p>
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
  const model = stats?.model ?? via.replace(localPrefix, "");
  return [model, duration(stats)].filter(p => p && !localLabels.includes(p));
}

function duration(stats?: RunStats): string {
  const seconds = stats ? Math.round(stats.elapsedMs / 1000) : 0;
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : seconds ? `${seconds} s` : "";
}
