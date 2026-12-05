import { ConfirmButton } from "@/components/ConfirmButton";
import { RunList } from "@/components/RunList";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { useClock } from "@/lib/clock";
import { navigate } from "@/lib/router";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";

export function History() {
  const runs = useStoreSelector(s => s.runs);
  const dispatch = useDispatch();
  const { now } = useClock();
  const finished = runs.some(r => r.status !== "running" && r.status !== "waiting");

  return (
    <div className={page.stack}>
      <header className={page.headerRow}>
        <h1 className={page.title}>Histórico</h1>
        {finished && (
          <ConfirmButton
            label="Limpar histórico"
            prompt="Apagar o histórico?"
            confirmLabel="Apagar"
            doneLabel="Histórico apagado"
            onConfirm={() => dispatch({ type: "clearHistory" })}
          />
        )}
      </header>

      {runs.length ? (
        <RunList runs={runs} now={now} />
      ) : (
        <EmptyState
          title="Nada por aqui ainda"
          description="Cada conversa com a IA aparece aqui, com tudo o que ela fez."
          action={<Button onClick={() => navigate({ name: "home" })}>Ir para o início</Button>}
        />
      )}
    </div>
  );
}
