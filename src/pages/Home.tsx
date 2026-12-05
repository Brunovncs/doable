import { ActionCard } from "@/components/ActionCard";
import { ActionTile } from "@/components/ActionTile";
import { ModelPicker } from "@/components/agents/ModelPicker";
import { RunList } from "@/components/RunList";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, rankedActions } from "@/data/catalog";
import type { Action } from "@/data/types";
import { greeting } from "@/lib/format";
import { useClock } from "@/lib/clock";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Home.module.css";

const examples = ["Meu computador está lento", "Recebi uma mensagem pedindo PIX", "A internet caiu de novo"];

export function Home() {
  const favorites = useStoreSelector(s => s.favorites);
  const installed = useStoreSelector(s => s.installed);
  const runs = useStoreSelector(s => s.runs);
  const name = useStoreSelector(s => s.settings.name).trim();
  const external = useStoreSelector(s => (s.connection.mode === "external" ? s.connection.external : null));
  const dispatch = useDispatch();
  const { askAgent } = useCommands();
  const { now, hour } = useClock();

  const quick = favorites.map(id => actionById.get(id)).filter((a): a is Action => Boolean(a && installed[a.id]?.enabled));

  const recommended = rankedActions.filter(a => !installed[a.id]).slice(0, 3);
  const recent = runs.slice(0, 4);

  return (
    <div className={page.stack}>
      <header className={styles.hero}>
        <h1 className={page.title}>
          {greeting(hour)}
          {name ? `, ${name}` : ""}. O que vamos resolver?
        </h1>
        <ChatComposer
          className={styles.composer}
          placeholder="Conte o que está acontecendo"
          allowAttachments={false}
          labels={{ send: "Enviar" }}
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
          <div className={styles.examples} aria-label="Exemplos">
            {examples.map(text => (
              <Button key={text} variant="ghost" size="sm" onClick={() => askAgent(text)}>
                {text}
              </Button>
            ))}
          </div>
        </div>
      </header>

      <section className={page.section} aria-labelledby="quick">
        <div className={page.sectionHead}>
          <h2 id="quick" className={page.sectionTitle}>
            Acesso rápido
          </h2>
          <a className={page.link} href={href({ name: "library" })}>
            Todas as suas ações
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
            title="Nenhuma ação no acesso rápido"
            description="Marque a estrela de uma ação para ela aparecer aqui."
            action={
              <Button variant="secondary" onClick={() => navigate({ name: "library" })}>
                Ver minhas ações
              </Button>
            }
          />
        )}
      </section>

      {recommended.length > 0 && (
        <section className={page.section} aria-labelledby="recommended">
          <div className={page.sectionHead}>
            <h2 id="recommended" className={page.sectionTitle}>
              Recomendadas para você
            </h2>
            <a className={page.link} href={href({ name: "marketplace", tab: "acoes" })}>
              Ver a loja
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
            Recentes
          </h2>
          {recent.length > 0 && (
            <a className={page.link} href={href({ name: "history" })}>
              Ver histórico
            </a>
          )}
        </div>
        {recent.length ? (
          <RunList runs={recent} now={now} />
        ) : (
          <p className={page.sectionHint}>Suas conversas aparecem aqui.</p>
        )}
      </section>
    </div>
  );
}
