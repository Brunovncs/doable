import { useMemo, useState } from "react";
import { BadgeCheck, Server } from "lucide-react";
import { ActionCard } from "@/components/ActionCard";
import { TitleWithInfo } from "@/components/InfoTip";
import { CollectionCard } from "@/components/CollectionCard";
import { Badge } from "@/components/arc/badge/badge";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { actions, categories, collections, mcps } from "@/data/catalog";
import { installLine } from "@/data/prompt";
import { navigate } from "@/lib/router";
import { useStore } from "@/state/context";
import page from "./page.module.css";
import styles from "./Marketplace.module.css";

type Tab = "acoes" | "colecoes" | "mcps";

const tabs = [
  { value: "acoes", label: "Ações" },
  { value: "colecoes", label: "Coleções" },
  { value: "mcps", label: "MCPs" },
];

const normalize = (text: string) => text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function Marketplace({ tab }: { tab: Tab }) {
  const { state } = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string[]>([]);
  const q = normalize(query.trim());

  const filteredActions = useMemo(
    () =>
      actions.filter(a => {
        if (category[0] && a.category !== category[0]) return false;
        return !q || normalize([a.name, a.summary, a.description, ...a.tags].join(" ")).includes(q);
      }),
    [q, category],
  );
  const featured = useMemo(() => [...actions].sort((a, b) => b.rating - a.rating).slice(0, 3), []);
  const filteredCollections = collections.filter(c => !q || normalize([c.name, c.description, c.author].join(" ")).includes(q));
  const filteredMcps = mcps.filter(m => !q || normalize([m.name, m.description, m.publisher, ...m.tools].join(" ")).includes(q));
  const browsing = !q && !category[0];

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <TitleWithInfo
          as="h1"
          className={page.title}
          title="Marketplace"
          info="Cada ação é um prompt que diz ao agente o que fazer e quais MCPs instalar para isso. Instalar uma ação só a coloca na sua home."
        />
        <p className={page.lead}>Ações prontas para instalar.</p>
      </header>

      <div className={styles.controls}>
        <SegmentedControl label="Ver" options={tabs} value={tab} onValueChange={value => navigate({ name: "marketplace", tab: value as Tab })} />
        <SearchField
          className={styles.search}
          label="Buscar no marketplace"
          placeholder={tab === "acoes" ? "Buscar ações" : tab === "colecoes" ? "Buscar coleções" : "Buscar MCPs"}
          value={query}
          onValueChange={setQuery}
        />
      </div>

      {tab === "acoes" && (
        <>
          <ChipGroup
            label="Categorias"
            options={categories.map(c => ({ value: c.id, label: c.name }))}
            value={category}
            onValueChange={setCategory}
            multiple={false}
            maxVisible={9}
          />
          {browsing && (
            <section className={page.section} aria-labelledby="featured">
              <h2 id="featured" className={page.sectionTitle}>
                Mais bem avaliadas
              </h2>
              <div className={page.grid}>
                {featured.map(action => (
                  <ActionCard key={action.id} action={action} />
                ))}
              </div>
            </section>
          )}
          <section className={page.section} aria-labelledby="all">
            <h2 id="all" className={page.sectionTitle}>
              {browsing ? "Todas as ações" : `${filteredActions.length} ${filteredActions.length === 1 ? "resultado" : "resultados"}`}
            </h2>
            {filteredActions.length ? (
              <div className={page.grid}>
                {filteredActions.map(action => (
                  <ActionCard key={action.id} action={action} />
                ))}
              </div>
            ) : (
              <EmptyState title="Nenhuma ação encontrada" description="Tente outra palavra ou outra categoria." />
            )}
          </section>
        </>
      )}

      {tab === "colecoes" &&
        (filteredCollections.length ? (
          <div className={page.gridWide}>
            {filteredCollections.map(collection => (
              <CollectionCard key={collection.id} collection={collection} />
            ))}
          </div>
        ) : (
          <EmptyState title="Nenhuma coleção encontrada" description="Tente outra palavra." />
        ))}

      {tab === "mcps" && (
        <section className={page.section} aria-labelledby="mcps">
          <TitleWithInfo
            id="mcps"
            className={page.sectionTitle}
            title="Ferramentas que as ações usam"
            info="MCPs são as ferramentas que o agente instala quando uma ação precisa. Você não precisa instalar nada daqui."
          />
          {filteredMcps.length ? (
            <div className={page.group}>
              {filteredMcps.map(mcp => {
                const usedBy = actions.filter(a => a.mcps.includes(mcp.id)).length;
                const installed = state.installedMcps.includes(mcp.id);
                return (
                  <div key={mcp.id} className={page.row}>
                    <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                    <div className={page.rowMain}>
                      <span className={styles.mcpName}>
                        {mcp.name}
                        {mcp.verified && <BadgeCheck size={14} strokeWidth={1.75} className={styles.verified} aria-label="Verificado" />}
                        <span className={styles.publisher}>{mcp.publisher}</span>
                      </span>
                      <span className={page.rowDetail}>{mcp.description}</span>
                      <code className={styles.command}>{installLine(mcp)}</code>
                    </div>
                    <div className={page.rowActions}>
                      <Badge tone="neutral" size="sm">
                        {usedBy} {usedBy === 1 ? "ação" : "ações"}
                      </Badge>
                      {installed && (
                        <Badge tone="success" size="sm" dot>
                          Instalado pelo agente
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="Nenhum MCP encontrado" description="Tente outra palavra." />
          )}
        </section>
      )}
    </div>
  );
}
