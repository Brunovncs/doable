import { ActionCard } from "@/components/ActionCard";
import { ActionTile } from "@/components/ActionTile";
import { ModelPicker } from "@/components/agents/ModelPicker";
import { RunList } from "@/components/RunList";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, rankedActions } from "@/data/catalog";
import type { Action } from "@/data/types";
import { texts } from "@/i18n";
import { greeting } from "@/lib/format";
import { useClock } from "@/lib/clock";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Home.module.css";

const t = texts({
  en: {
    example1: "My computer is slow",
    example2: "I got a message asking for a bank transfer",
    example3: "The internet went down again",
    question: "What should we fix?",
    placeholder: "Tell me what's going on",
    send: "Send",
    examples: "Examples",
    quick: "Quick access",
    allActions: "All your actions",
    quickEmpty: "No actions in quick access",
    quickEmptyDetail: "Star an action to make it show up here.",
    seeActions: "See my actions",
    recommended: "Recommended for you",
    seeStore: "See the store",
    recent: "Recent",
    seeHistory: "See history",
    recentEmpty: "Your conversations show up here.",
  },
  "pt-BR": {
    example1: "Meu computador está lento",
    example2: "Recebi uma mensagem pedindo PIX",
    example3: "A internet caiu de novo",
    question: "O que vamos resolver?",
    placeholder: "Conte o que está acontecendo",
    send: "Enviar",
    examples: "Exemplos",
    quick: "Acesso rápido",
    allActions: "Todas as suas ações",
    quickEmpty: "Nenhuma ação no acesso rápido",
    quickEmptyDetail: "Marque a estrela de uma ação para ela aparecer aqui.",
    seeActions: "Ver minhas ações",
    recommended: "Recomendadas para você",
    seeStore: "Ver a loja",
    recent: "Recentes",
    seeHistory: "Ver histórico",
    recentEmpty: "Suas conversas aparecem aqui.",
  },
  es: {
    example1: "Mi computadora está lenta",
    example2: "Recibí un mensaje pidiendo una transferencia",
    example3: "Se cayó el internet otra vez",
    question: "¿Qué resolvemos?",
    placeholder: "Cuéntame qué está pasando",
    send: "Enviar",
    examples: "Ejemplos",
    quick: "Acceso rápido",
    allActions: "Todas tus acciones",
    quickEmpty: "Ninguna acción en el acceso rápido",
    quickEmptyDetail: "Marca la estrella de una acción para que aparezca aquí.",
    seeActions: "Ver mis acciones",
    recommended: "Recomendadas para ti",
    seeStore: "Ver la tienda",
    recent: "Recientes",
    seeHistory: "Ver historial",
    recentEmpty: "Tus conversaciones aparecen aquí.",
  },
});

export function Home() {
  const favorites = useStoreSelector(s => s.favorites);
  const installed = useStoreSelector(s => s.installed);
  const runs = useStoreSelector(s => s.runs);
  const name = useStoreSelector(s => s.settings.name).trim();
  const external = useStoreSelector(s => (s.connection.mode === "external" ? s.connection.external : null));
  const dispatch = useDispatch();
  const { askAgent } = useCommands();
  const { now, hour } = useClock();
  const s = t();
  const examples = [s.example1, s.example2, s.example3];

  const quick = favorites.map(id => actionById.get(id)).filter((a): a is Action => Boolean(a && installed[a.id]?.enabled));

  const recommended = rankedActions.filter(a => !installed[a.id]).slice(0, 3);
  const recent = runs.slice(0, 4);

  return (
    <div className={page.stack}>
      <header className={styles.hero}>
        <h1 className={page.title}>
          {greeting(hour)}
          {name ? `, ${name}` : ""}. {s.question}
        </h1>
        <ChatComposer
          className={styles.composer}
          placeholder={s.placeholder}
          allowAttachments={false}
          labels={{ send: s.send }}
          onSend={draft => {
            const text = draft.text.trim();
            if (text) askAgent(text);
          }}
        />
        <div className={styles.below}>
          {external && (
            <ModelPicker
              agent={external.agent}
              value={external.models?.[external.agent]}
              onChange={model => dispatch({ type: "setAgentModel", agent: external.agent, model })}
            />
          )}
          <div className={styles.examples} aria-label={s.examples}>
            {examples.map(example => (
              <Button key={example} variant="ghost" size="sm" onClick={() => askAgent(example)}>
                {example}
              </Button>
            ))}
          </div>
        </div>
      </header>

      <section className={page.section} aria-labelledby="quick">
        <div className={page.sectionHead}>
          <h2 id="quick" className={page.sectionTitle}>
            {s.quick}
          </h2>
          <a className={page.link} href={href({ name: "library" })}>
            {s.allActions}
          </a>
        </div>
        {quick.length ? (
          <div className={styles.quickGrid}>
            {quick.map(action => (
              <ActionTile key={action.id} action={action} size="lg" />
            ))}
          </div>
        ) : (
          <EmptyState
            title={s.quickEmpty}
            description={s.quickEmptyDetail}
            action={
              <Button variant="secondary" onClick={() => navigate({ name: "library" })}>
                {s.seeActions}
              </Button>
            }
          />
        )}
      </section>

      {recommended.length > 0 && (
        <section className={page.section} aria-labelledby="recommended">
          <div className={page.sectionHead}>
            <h2 id="recommended" className={page.sectionTitle}>
              {s.recommended}
            </h2>
            <a className={page.link} href={href({ name: "marketplace", tab: "acoes" })}>
              {s.seeStore}
            </a>
          </div>
          <div className={page.grid}>
            {recommended.map(action => (
              <ActionCard key={action.id} action={action} />
            ))}
          </div>
        </section>
      )}

      <section className={page.section} aria-labelledby="recent">
        <div className={page.sectionHead}>
          <h2 id="recent" className={page.sectionTitle}>
            {s.recent}
          </h2>
          {recent.length > 0 && (
            <a className={page.link} href={href({ name: "history" })}>
              {s.seeHistory}
            </a>
          )}
        </div>
        {recent.length ? (
          <RunList runs={recent} now={now} />
        ) : (
          <p className={page.sectionHint}>{s.recentEmpty}</p>
        )}
      </section>
    </div>
  );
}
