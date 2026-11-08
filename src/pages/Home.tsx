import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ActionCard } from "@/components/ActionCard";
import { ActionIcon } from "@/components/ActionIcon";
import { ActionTile } from "@/components/ActionTile";
import { RunStatusBadge } from "@/components/RunStatusBadge";
import { Button } from "@/components/arc/button/button";
import { ChatComposer } from "@/components/arc/chat-thread/chat-thread";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import { actionById, actions, categories } from "@/data/catalog";
import type { Action } from "@/data/types";
import { formatWhen, greeting } from "@/lib/format";
import { useClock } from "@/lib/clock";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useStore } from "@/state/context";
import page from "./page.module.css";
import styles from "./Home.module.css";

const examples = ["Meu computador está lento", "Recebi uma mensagem pedindo PIX", "A internet caiu de novo"];

export function Home() {
  const { state } = useStore();
  const { askAgent } = useCommands();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string[]>([]);
  const { now, hour } = useClock();

  const enabled = useMemo(() => actions.filter(a => state.installed[a.id]?.enabled), [state.installed]);
  const quick = state.favorites.map(id => actionById.get(id)).filter((a): a is Action => Boolean(a && state.installed[a.id]?.enabled));

  const filterOptions = useMemo(() => {
    const used = new Set(enabled.map(a => a.category));
    return [
      ...state.customCategories.map(c => ({ value: `custom:${c.id}`, label: c.name })),
      ...categories.filter(c => used.has(c.id)).map(c => ({ value: c.id, label: c.name })),
    ];
  }, [enabled, state.customCategories]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR");
    const selected = filter[0];
    const custom = selected?.startsWith("custom:") ? state.customCategories.find(c => `custom:${c.id}` === selected) : undefined;
    return enabled.filter(a => {
      if (custom && !custom.actionIds.includes(a.id)) return false;
      if (selected && !custom && a.category !== selected) return false;
      if (!q) return true;
      return [a.name, a.summary, ...a.tags].join(" ").toLocaleLowerCase("pt-BR").includes(q);
    });
  }, [enabled, query, filter, state.customCategories]);

  const recommended = actions
    .filter(a => !state.installed[a.id])
    .sort((a, b) => b.installs - a.installs)
    .slice(0, 3);
  const recent = state.runs.slice(0, 4);
  const name = state.settings.name.trim();

  return (
    <div className={page.stack}>
      <header className={styles.hero}>
        <h1 className={page.title}>
          {greeting(hour)}
          {name ? `, ${name}` : ""}. O que vamos resolver?
        </h1>
        <p className={page.lead}>Escolha uma ação ou descreva o que você precisa. O agente instala o que for preciso e cuida do resto.</p>
        <ChatComposer
          className={styles.composer}
          placeholder="Descreva o que você precisa resolver"
          allowAttachments={false}
          labels={{ send: "Enviar" }}
          onSend={draft => {
            const text = draft.text.trim();
            if (text) askAgent(text);
          }}
        />
        <div className={styles.examples} aria-label="Exemplos">
          {examples.map(text => (
            <Button key={text} variant="ghost" size="sm" onClick={() => askAgent(text)}>
              {text}
            </Button>
          ))}
        </div>
      </header>

      <section className={page.section} aria-labelledby="quick">
        <div className={page.sectionHead}>
          <h2 id="quick" className={page.sectionTitle}>
            Acesso rápido
          </h2>
          <a className={page.link} href={href({ name: "library" })}>
            Organizar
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

      <section className={page.section} aria-labelledby="mine">
        <div className={page.sectionHead}>
          <h2 id="mine" className={page.sectionTitle}>
            Suas ações
          </h2>
          <SearchField className={styles.search} label="Buscar nas suas ações" placeholder="Buscar nas suas ações" value={query} onValueChange={setQuery} />
        </div>
        {filterOptions.length > 1 && <ChipGroup label="Categorias" options={filterOptions} value={filter} onValueChange={setFilter} multiple={false} maxVisible={8} />}
        {visible.length ? (
          <div className={page.grid}>
            {visible.map(action => (
              <ActionTile key={action.id} action={action} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={enabled.length ? "Nada encontrado" : "Nenhuma ação ativa"}
            description={enabled.length ? "Tente outra palavra ou procure no marketplace." : "Instale ações no marketplace para começar."}
            action={
              <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
                Abrir marketplace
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
              Ver marketplace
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
          <div className={page.group}>
            {recent.map(run => {
              const action = run.actionId ? actionById.get(run.actionId) : undefined;
              return (
                <a key={run.id} className={`${page.row} ${styles.runRow}`} href={href({ name: "run", id: run.id })}>
                  <ActionIcon name={action?.icon ?? "chat"} className={page.rowIcon} />
                  <span className={page.rowMain}>
                    <span className={page.rowTitle}>{run.title}</span>
                    <span className={page.rowDetail}>{formatWhen(run.startedAt, now)}</span>
                  </span>
                  <RunStatusBadge status={run.status} />
                  <ChevronRight size={16} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                </a>
              );
            })}
          </div>
        ) : (
          <p className={page.sectionHint}>Suas execuções aparecem aqui.</p>
        )}
      </section>
    </div>
  );
}
