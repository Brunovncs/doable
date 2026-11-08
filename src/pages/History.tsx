import { ChevronRight } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { TitleWithInfo } from "@/components/InfoTip";
import { RunStatusBadge } from "@/components/RunStatusBadge";
import { Button } from "@/components/arc/button/button";
import { ConfirmMorph } from "@/components/arc/confirm-morph/confirm-morph";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById } from "@/data/catalog";
import { formatWhen } from "@/lib/format";
import { useClock } from "@/lib/clock";
import { href, navigate } from "@/lib/router";
import { useStore } from "@/state/context";
import page from "./page.module.css";
import styles from "./History.module.css";

export function History() {
  const { state, dispatch } = useStore();
  const { now } = useClock();
  const finished = state.runs.some(r => r.status !== "running" && r.status !== "waiting");

  return (
    <div className={page.stack}>
      <header className={page.headerRow}>
        <TitleWithInfo as="h1" className={page.title} title="Histórico" info="Tudo o que o agente fez a seu pedido: o prompt enviado, cada passo e o que você permitiu." />
        {finished && (
          <ConfirmMorph
            label="Limpar histórico"
            prompt="Apagar o histórico?"
            confirmLabel="Apagar"
            cancelLabel="Cancelar"
            doneLabel="Histórico apagado"
            onConfirm={() => dispatch({ type: "clearHistory" })}
          />
        )}
      </header>

      {state.runs.length ? (
        <div className={page.group}>
          {state.runs.map(run => {
            const action = run.actionId ? actionById.get(run.actionId) : undefined;
            const approvals = run.messages.filter(m => m.kind === "approval");
            return (
              <a key={run.id} className={`${page.row} ${styles.row}`} href={href({ name: "run", id: run.id })}>
                <ActionIcon name={action?.icon ?? "chat"} className={page.rowIcon} />
                <span className={page.rowMain}>
                  <span className={page.rowTitle}>{run.title}</span>
                  <span className={page.rowDetail}>
                    {formatWhen(run.startedAt, now)}
                    {action ? "" : " · pedido livre"}
                    {approvals.length ? ` · ${approvals.length} ${approvals.length === 1 ? "confirmação" : "confirmações"}` : ""}
                  </span>
                </span>
                <RunStatusBadge status={run.status} />
                <ChevronRight size={16} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
              </a>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="Nada por aqui ainda"
          description="Quando você usar uma ação, ela aparece aqui com tudo o que o agente fez."
          action={<Button onClick={() => navigate({ name: "home" })}>Ir para o início</Button>}
        />
      )}
    </div>
  );
}
