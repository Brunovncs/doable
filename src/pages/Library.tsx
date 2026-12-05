import { useMemo, useState, type FormEvent } from "react";
import { Check, FolderPlus, Star } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { ActionTile } from "@/components/ActionTile";
import { ConfirmButton } from "@/components/ConfirmButton";
import { TitleWithInfo } from "@/components/InfoTip";
import { ImportCollectionButton, ShareCollectionButton } from "@/components/ShareCollection";
import { Button } from "@/components/arc/button/button";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { Input } from "@/components/arc/input/input";
import { ReorderableList } from "@/components/arc/reorderable-list/reorderable-list";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Switch } from "@/components/arc/switch/switch";
import { actionById, actions, categories } from "@/data/catalog";
import type { Action } from "@/data/types";
import { href, navigate } from "@/lib/router";
import { uid } from "@/lib/uid";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Library.module.css";

export function Library() {
  const installedById = useStoreSelector(s => s.installed);
  const favoriteIds = useStoreSelector(s => s.favorites);
  const customCategories = useStoreSelector(s => s.customCategories);
  const dispatch = useDispatch();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const installed = actions.filter(a => installedById[a.id]);
  // Desativada some do início, então também não entra na ordem do acesso rápido (mas continua favorita).
  const favorites = favoriteIds.map(id => actionById.get(id)).filter((a): a is Action => Boolean(a && installedById[a.id]?.enabled));
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string[]>([]);

  const enabled = useMemo(() => actions.filter(a => installedById[a.id]?.enabled), [installedById]);

  const filterOptions = useMemo(() => {
    const used = new Set(enabled.map(a => a.category));
    return [
      ...customCategories.map(c => ({ value: `custom:${c.id}`, label: c.name })),
      ...categories.filter(c => used.has(c.id)).map(c => ({ value: c.id, label: c.name })),
    ];
  }, [enabled, customCategories]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR");
    const selected = filter[0];
    const custom = selected?.startsWith("custom:") ? customCategories.find(c => `custom:${c.id}` === selected) : undefined;
    return enabled.filter(a => {
      if (custom && !custom.actionIds.includes(a.id)) return false;
      if (selected && !custom && a.category !== selected) return false;
      if (!q) return true;
      return [a.name, a.summary, ...a.tags].join(" ").toLocaleLowerCase("pt-BR").includes(q);
    });
  }, [enabled, query, filter, customCategories]);

  function createCategory(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Dê um nome para a categoria.");
    if (customCategories.some(c => c.name.toLocaleLowerCase("pt-BR") === trimmed.toLocaleLowerCase("pt-BR"))) return setError("Já existe uma categoria com esse nome.");
    dispatch({ type: "addCategory", category: { id: uid("cat"), name: trimmed, actionIds: [] } });
    setName("");
    setError(undefined);
  }

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <h1 className={page.title}>Minhas ações</h1>
      </header>

      <section className={page.section} aria-labelledby="mine">
        <div className={page.sectionHead}>
          <h2 id="mine" className={page.sectionTitle}>
            Suas ações
          </h2>
          <SearchField wrapperClassName={styles.search} hideLabel label="Buscar nas suas ações" placeholder="Buscar nas suas ações" value={query} onValueChange={setQuery} />
        </div>
        {filterOptions.length > 1 && <ChipGroup label="Filtrar por categoria" options={filterOptions} value={filter} onValueChange={setFilter} multiple={false} />}
        {visible.length ? (
          <div className={page.grid}>
            {visible.map(action => (
              <ActionTile key={action.id} action={action} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={enabled.length ? "Nada encontrado" : "Nenhuma ação ativa"}
            description={enabled.length ? "Tente outra palavra ou procure na loja." : "Adicione ações pela loja ou ative as que você já tem."}
            action={
              <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
                Abrir a loja
              </Button>
            }
          />
        )}
      </section>

      <section className={page.section} aria-labelledby="order">
        <div className={page.header}>
          <h2 id="order" className={page.sectionTitle}>
            Acesso rápido
          </h2>
          <p className={page.sectionHint}>Arraste para mudar a ordem no início.</p>
        </div>
        {favorites.length ? (
          <ReorderableList
            label="Ordem do acesso rápido"
            items={favorites.map(a => ({ id: a.id, title: a.name, detail: a.summary }))}
            onReorder={items => {
              const shown = new Set(items.map(i => i.id));
              dispatch({ type: "reorderFavorites", ids: [...items.map(i => i.id), ...favoriteIds.filter(id => !shown.has(id))] });
            }}
          />
        ) : (
          <p className={page.sectionHint}>Nenhuma ação no acesso rápido. Marque a estrela de uma ação abaixo.</p>
        )}
      </section>

      <section className={page.section} aria-labelledby="installed">
        <div className={page.sectionHead}>
          <h2 id="installed" className={page.sectionTitle}>
            Gerenciar ({installed.length})
          </h2>
          <a className={page.link} href={href({ name: "marketplace", tab: "acoes" })}>
            Adicionar mais
          </a>
        </div>
        {installed.length ? (
          <div className={page.group}>
            {installed.map(action => {
              const entry = installedById[action.id]!;
              const favorite = favoriteIds.includes(action.id);
              const switchId = `enabled-${action.id}`;
              return (
                <div key={action.id} className={page.row} data-disabled={!entry.enabled || undefined}>
                  <ActionIcon name={action.icon} className={page.rowIcon} />
                  <a className={`${page.rowMain} ${styles.rowLink}`} href={href({ name: "action", id: action.id })}>
                    <span id={`${switchId}-label`} className={page.rowTitle}>
                      {action.name}
                    </span>
                    <span className={page.rowDetail}>{entry.enabled ? action.summary : "Desativada: escondida do início e da lista acima"}</span>
                  </a>
                  <div className={page.rowActions}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-pressed={favorite}
                      aria-label={favorite ? `Remover ${action.name} do acesso rápido` : `Adicionar ${action.name} ao acesso rápido`}
                      onClick={() => dispatch({ type: "toggleFavorite", id: action.id })}
                    >
                      <Star size={16} strokeWidth={1.75} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
                    </Button>
                    {customCategories.length > 0 && (
                      // O menu do Arc só aceita o texto visível: o grupo diz de qual ação são estas categorias.
                      <div role="group" aria-label={`Categorias de ${action.name}`}>
                        <DropdownMenu
                          label="Categorias"
                          items={customCategories.map(c => ({
                            label: c.name,
                            icon: c.actionIds.includes(action.id) ? <Check size={15} strokeWidth={2} /> : <span />,
                            onSelect: () => dispatch({ type: "toggleInCategory", categoryId: c.id, actionId: action.id }),
                          }))}
                        />
                      </div>
                    )}
                    <Switch
                      aria-labelledby={`${switchId}-label`}
                      checked={entry.enabled}
                      onCheckedChange={on => dispatch({ type: "setEnabled", id: action.id, enabled: on })}
                    />
                    <ConfirmButton
                      label="Remover"
                      prompt="Remover?"
                      confirmLabel="Remover"
                      doneLabel="Removida"
                      onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="Nenhuma ação ainda"
            description="A loja tem ações prontas para os problemas mais comuns."
            action={<Button onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>Abrir a loja</Button>}
          />
        )}
      </section>

      <section className={page.section} aria-labelledby="categories">
        <TitleWithInfo
          id="categories"
          className={page.sectionTitle}
          title="Suas categorias"
          info="Uma categoria com ações pode ser compartilhada por um código, como uma coleção. Quem recebe cola o código em Importar coleção."
        />
        <form className={styles.form} onSubmit={createCategory}>
          <Input
            label="Nova categoria"
            placeholder="Ex.: PC do escritório"
            value={name}
            error={error}
            onChange={event => {
              setName(event.target.value);
              if (error) setError(undefined);
            }}
          />
          <Button type="submit" variant="secondary">
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" />
            Criar
          </Button>
          <ImportCollectionButton />
        </form>
        {customCategories.length > 0 && (
          <div className={page.group}>
            {customCategories.map(category => (
              <div key={category.id} className={page.row}>
                <div className={page.rowMain}>
                  <span className={page.rowTitle}>{category.name}</span>
                  <span className={page.rowDetail}>
                    {category.actionIds.length
                      ? category.actionIds
                          .map(id => actionById.get(id)?.name)
                          .filter(Boolean)
                          .join(", ")
                      : "Vazia. Use o menu Categorias de cada ação para adicionar."}
                  </span>
                </div>
                <div className={page.rowActions}>
                  {category.actionIds.length > 0 && <ShareCollectionButton name={category.name} actionIds={category.actionIds} />}
                  <ConfirmButton
                    label="Apagar"
                    prompt="Apagar categoria?"
                    confirmLabel="Apagar"
                    doneLabel="Apagada"
                    onConfirm={() => dispatch({ type: "removeCategory", id: category.id })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
