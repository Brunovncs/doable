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
import { locale, texts } from "@/i18n";
import { navigate } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Marketplace.module.css";

type Tab = "acoes" | "colecoes" | "mcps";

const t = texts({
  en: {
    actions: "Actions",
    collections: "Collections",
    tools: "Tools",
    recommended: "Recommended",
    recommendedHint: "The most requested for everyday computer use.",
    onPc: "On your computer",
    internet: "Internet and everyday life",
    title: "Store",
    titleInfo: "Adding an action only puts it in your actions. It doesn't install anything on the computer.",
    view: "View",
    searchStore: "Search the store",
    searchActions: "Search actions",
    searchCollections: "Search collections",
    searchTools: "Search tools",
    categories: "Categories",
    results: (n: number) => (n === 1 ? "1 result" : `${n} results`),
    noActions: "No actions found",
    noActionsDetail: "Try another word or another category.",
    noCollections: "No collections found",
    tryAnotherWord: "Try another word.",
    toolsTitle: "Tools the actions use",
    toolsInfo: "The AI sets each one up when an action needs it. You don't need to install anything from here.",
    verified: "Verified",
    actionCount: (n: number) => (n === 1 ? "1 action" : `${n} actions`),
    used: "Already used",
    noTools: "No tools found",
  },
  "pt-BR": {
    actions: "Ações",
    collections: "Coleções",
    tools: "Ferramentas",
    recommended: "Recomendadas",
    recommendedHint: "As mais pedidas para o dia a dia no computador.",
    onPc: "No seu computador",
    internet: "Internet e dia a dia",
    title: "Loja",
    titleInfo: "Adicionar uma ação só a coloca nas suas ações. Ela não instala nada no computador.",
    view: "Ver",
    searchStore: "Buscar na loja",
    searchActions: "Buscar ações",
    searchCollections: "Buscar coleções",
    searchTools: "Buscar ferramentas",
    categories: "Categorias",
    results: (n: number) => `${n} ${n === 1 ? "resultado" : "resultados"}`,
    noActions: "Nenhuma ação encontrada",
    noActionsDetail: "Tente outra palavra ou outra categoria.",
    noCollections: "Nenhuma coleção encontrada",
    tryAnotherWord: "Tente outra palavra.",
    toolsTitle: "Ferramentas que as ações usam",
    toolsInfo: "A IA prepara cada uma quando uma ação precisa. Não é preciso instalar nada daqui.",
    verified: "Verificado",
    actionCount: (n: number) => `${n} ${n === 1 ? "ação" : "ações"}`,
    used: "Já usada",
    noTools: "Nenhuma ferramenta encontrada",
  },
  es: {
    actions: "Acciones",
    collections: "Colecciones",
    tools: "Herramientas",
    recommended: "Recomendadas",
    recommendedHint: "Las más pedidas para el día a día en la computadora.",
    onPc: "En tu computadora",
    internet: "Internet y día a día",
    title: "Tienda",
    titleInfo: "Agregar una acción solo la pone en tus acciones. No instala nada en la computadora.",
    view: "Ver",
    searchStore: "Buscar en la tienda",
    searchActions: "Buscar acciones",
    searchCollections: "Buscar colecciones",
    searchTools: "Buscar herramientas",
    categories: "Categorías",
    results: (n: number) => `${n} ${n === 1 ? "resultado" : "resultados"}`,
    noActions: "No se encontró ninguna acción",
    noActionsDetail: "Prueba otra palabra u otra categoría.",
    noCollections: "No se encontró ninguna colección",
    tryAnotherWord: "Prueba otra palabra.",
    toolsTitle: "Herramientas que usan las acciones",
    toolsInfo: "La IA prepara cada una cuando una acción la necesita. No hace falta instalar nada desde aquí.",
    verified: "Verificado",
    actionCount: (n: number) => `${n} ${n === 1 ? "acción" : "acciones"}`,
    used: "Ya usada",
    noTools: "No se encontró ninguna herramienta",
  },
});

/**
 * Prateleiras da loja: as recomendadas (os pedidos mais comuns) primeiro e depois o resto, na ordem de
 * `rankedActions`, com o que mexe no computador antes da internet. Uma ação aparece numa prateleira só.
 */
const others = rankedActions.filter(a => !recommendedIds.includes(a.id));
const onPc = others.filter(a => actionTier(a) <= 1);
const online = others.filter(a => actionTier(a) >= 2);

const normalize = (text: string) => text.toLocaleLowerCase(locale()).normalize("NFD").replace(/[̀-ͯ]/g, "");

export function Marketplace({ tab }: { tab: Tab }) {
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string[]>([]);
  const q = normalize(query.trim());
  const s = t();
  const tabs = [
    { value: "acoes", label: s.actions },
    { value: "colecoes", label: s.collections },
    { value: "mcps", label: s.tools },
  ];
  const shelves = [
    { id: "recomendadas", title: s.recommended, hint: s.recommendedHint, list: recommendedActions },
    { id: "no-pc", title: s.onPc, list: onPc },
    { id: "internet", title: s.internet, list: online },
  ];

  const filteredActions = useMemo(
    () =>
      rankedActions.filter(a => {
        if (category[0] && a.category !== category[0]) return false;
        return !q || normalize([a.name, a.summary, a.description, ...a.tags].join(" ")).includes(q);
      }),
    [q, category],
  );
  const filteredCollections = collections.filter(c => !q || normalize([c.name, c.description].join(" ")).includes(q));
  // As ferramentas embutidas no OpenDoo primeiro; as baixadas do npm depois.
  const filteredMcps = mcps.filter(m => !q || normalize([m.name, m.description, m.publisher, ...m.tools].join(" ")).includes(q));
  const browsing = !q && !category[0];

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <TitleWithInfo
          as="h1"
          className={page.title}
          title={s.title}
          info={s.titleInfo}
        />
      </header>

      <div className={styles.controls}>
        <SegmentedControl label={s.view} options={tabs} value={tab} onValueChange={value => navigate({ name: "marketplace", tab: value as Tab })} />
        <SearchField
          wrapperClassName={styles.search}
          hideLabel
          label={s.searchStore}
          placeholder={tab === "acoes" ? s.searchActions : tab === "colecoes" ? s.searchCollections : s.searchTools}
          value={query}
          onValueChange={setQuery}
        />
      </div>

      {tab === "acoes" && (
        <>
          <ChipGroup
            label={s.categories}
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
                {s.results(filteredActions.length)}
              </h2>
              {filteredActions.length ? (
                <div className={page.grid}>
                  {filteredActions.map(action => (
                    <ActionCard key={action.id} action={action} />
                  ))}
                </div>
              ) : (
                <EmptyState title={s.noActions} description={s.noActionsDetail} />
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
          <EmptyState title={s.noCollections} description={s.tryAnotherWord} />
        ))}

      {tab === "mcps" && (
        <section className={page.section} aria-labelledby="mcps">
          <TitleWithInfo
            id="mcps"
            className={page.sectionTitle}
            title={s.toolsTitle}
            info={s.toolsInfo}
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
                        {mcp.verified && <BadgeCheck size={14} strokeWidth={1.75} className={styles.verified} aria-label={s.verified} />}
                        <span className={styles.publisher}>{mcp.publisher}</span>
                      </span>
                      <span className={page.rowDetail}>{mcp.description}</span>
                      <TechDetails>
                        <code>{installLine(mcp)}</code>
                      </TechDetails>
                    </div>
                    <div className={page.rowActions}>
                      <Badge tone="neutral" size="sm">
                        {s.actionCount(usedBy)}
                      </Badge>
                      {installed && (
                        <Badge tone="success" size="sm" dot>
                          {s.used}
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState title={s.noTools} description={s.tryAnotherWord} />
          )}
        </section>
      )}
    </div>
  );
}
