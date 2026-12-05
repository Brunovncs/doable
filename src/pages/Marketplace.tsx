import { useMemo, useState } from "react";
import { BadgeCheck, Server } from "lucide-react";
import { ActionCard } from "@/components/ActionCard";
import { TitleWithInfo } from "@/components/InfoTip";
import { CollectionCard } from "@/components/CollectionCard";
import { TechDetails } from "@/components/TechDetails";
import { Badge } from "@/components/arc/badge/badge";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { actionTier, categories, collections, mcps, rankedActions, recommendedActions, recommendedIds } from "@/data/catalog";
import { installLine } from "@/data/prompt";
import { navigate } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Marketplace.module.css";

type Tab = "acoes" | "colecoes" | "mcps";

const tabs = [
  { value: "acoes", label: "Ações" },
  { value: "colecoes", label: "Coleções" },
  { value: "mcps", label: "Ferramentas" },
];

/**
 * Prateleiras da loja: as recomendadas (os pedidos mais comuns) primeiro e depois o resto, na ordem de
 * `rankedActions`, com o que mexe no computador antes da internet. Uma ação aparece numa prateleira só.
 */
const others = rankedActions.filter(a => !recommendedIds.includes(a.id));
const shelves = [
  { id: "recomendadas", title: "Recomendadas", hint: "As mais pedidas para o dia a dia no computador.", list: recommendedActions },
  { id: "no-pc", title: "No seu computador", list: others.filter(a => actionTier(a) <= 1) },
  { id: "internet", title: "Internet e dia a dia", list: others.filter(a => actionTier(a) >= 2) },
];

const normalize = (text: string) => text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function Marketplace({ tab }: { tab: Tab }) {
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string[]>([]);
  const q = normalize(query.trim());

  const filteredActions = useMemo(
    () =>
      rankedActions.filter(a => {
        if (category[0] && a.category !== category[0]) return false;
        return !q || normalize([a.name, a.summary, a.description, ...a.tags].join(" ")).includes(q);
      }),
    [q, category],
  );
  const filteredCollections = collections.filter(c => !q || normalize([c.name, c.description].join(" ")).includes(q));
  // As ferramentas embutidas no Doable primeiro; as baixadas do npm depois.
  const filteredMcps = mcps.filter(m => !q || normalize([m.name, m.description, m.publisher, ...m.tools].join(" ")).includes(q));
  const browsing = !q && !category[0];

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <TitleWithInfo
          as="h1"
          className={page.title}
          title="Loja"
          info="Adicionar uma ação só a coloca nas suas ações. Ela não instala nada no computador."
        />
      </header>

      <div className={styles.controls}>
        <SegmentedControl label="Ver" options={tabs} value={tab} onValueChange={value => navigate({ name: "marketplace", tab: value as Tab })} />
        <SearchField
          wrapperClassName={styles.search}
          hideLabel
          label="Buscar na loja"
          placeholder={tab === "acoes" ? "Buscar ações" : tab === "colecoes" ? "Buscar coleções" : "Buscar ferramentas"}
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
          />
          {browsing ? (
            shelves.map(shelf => {
              if (!shelf.list.length) return null;
              return (
                <section key={shelf.id} className={page.section} aria-labelledby={shelf.id}>
                  <h2 id={shelf.id} className={page.sectionTitle}>
                    {shelf.title}
                  </h2>
                  {shelf.hint && <p className={page.sectionHint}>{shelf.hint}</p>}
                  <div className={page.grid}>
                    {shelf.list.map(action => (
                      <ActionCard key={action.id} action={action} />
                    ))}
                  </div>
                </section>
              );
            })
          ) : (
            <section className={page.section} aria-labelledby="all">
              <h2 id="all" className={page.sectionTitle}>
                {`${filteredActions.length} ${filteredActions.length === 1 ? "resultado" : "resultados"}`}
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
          )}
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
            info="A IA prepara cada uma quando uma ação precisa. Não é preciso instalar nada daqui."
          />
          {filteredMcps.length ? (
            <div className={page.group}>
              {filteredMcps.map(mcp => {
                const usedBy = rankedActions.filter(a => a.mcps.includes(mcp.id)).length;
                const installed = installedMcps.includes(mcp.id);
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
                      <TechDetails>
                        <code>{installLine(mcp)}</code>
                      </TechDetails>
                    </div>
                    <div className={page.rowActions}>
                      <Badge tone="neutral" size="sm">
                        {usedBy} {usedBy === 1 ? "ação" : "ações"}
                      </Badge>
                      {installed && (
                        <Badge tone="success" size="sm" dot>
                          Já usada
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title="Nenhuma ferramenta encontrada" description="Tente outra palavra." />
          )}
        </section>
      )}
    </div>
  );
}
