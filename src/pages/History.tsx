import { ConfirmButton } from "@/components/ConfirmButton";
import { RunList } from "@/components/RunList";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { texts } from "@/i18n";
import { useClock } from "@/lib/clock";
import { navigate } from "@/lib/router";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";

const t = texts({
  en: {
    title: "History",
    clear: "Clear history",
    clearPrompt: "Delete the history?",
    delete: "Delete",
    cleared: "History deleted",
    empty: "Nothing here yet",
    emptyDetail: "Every conversation with the AI shows up here, with everything it did.",
    goHome: "Go to home",
  },
  "pt-BR": {
    title: "Histórico",
    clear: "Limpar histórico",
    clearPrompt: "Apagar o histórico?",
    delete: "Apagar",
    cleared: "Histórico apagado",
    empty: "Nada por aqui ainda",
    emptyDetail: "Cada conversa com a IA aparece aqui, com tudo o que ela fez.",
    goHome: "Ir para o início",
  },
  es: {
    title: "Historial",
    clear: "Borrar historial",
    clearPrompt: "¿Borrar el historial?",
    delete: "Borrar",
    cleared: "Historial borrado",
    empty: "Nada por aquí todavía",
    emptyDetail: "Cada conversación con la IA aparece aquí, con todo lo que hizo.",
    goHome: "Ir al inicio",
  },
});

export function History() {
  const runs = useStoreSelector(s => s.runs);
  const dispatch = useDispatch();
  const { now } = useClock();
  const s = t();
  const finished = runs.some(r => r.status !== "running" && r.status !== "waiting");

  return (
    <div className={page.stack}>
      <header className={page.headerRow}>
        <h1 className={page.title}>{s.title}</h1>
        {finished && (
          <ConfirmButton
            label={s.clear}
            prompt={s.clearPrompt}
            confirmLabel={s.delete}
            doneLabel={s.cleared}
            onConfirm={() => dispatch({ type: "clearHistory" })}
          />
        )}
      </header>

      {runs.length ? (
        <RunList runs={runs} now={now} />
      ) : (
        <EmptyState
          title={s.empty}
          description={s.emptyDetail}
          action={<Button onClick={() => navigate({ name: "home" })}>{s.goHome}</Button>}
        />
      )}
    </div>
  );
}
