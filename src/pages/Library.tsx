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
import { locale, texts } from "@/i18n";
import { href, navigate } from "@/lib/router";
import { uid } from "@/lib/uid";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./Library.module.css";

const t = texts({
  en: {
    nameRequired: "Give the category a name.",
    nameTaken: "There's already a category with that name.",
    title: "My actions",
    yours: "Your actions",
    search: "Search your actions",
    filter: "Filter by category",
    nothingFound: "Nothing found",
    noneActive: "No active actions",
    nothingFoundDetail: "Try another word or look in the store.",
    noneActiveDetail: "Add actions from the store or turn on the ones you already have.",
    openStore: "Open the store",
    quick: "Quick access",
    quickHint: "Drag to change the order on the home screen.",
    quickOrder: "Quick access order",
    quickEmpty: "No actions in quick access. Star an action below.",
    manage: (n: number) => `Manage (${n})`,
    addMore: "Add more",
    disabled: "Turned off: hidden from home and from the list above",
    unfavorite: (name: string) => `Remove ${name} from quick access`,
    favorite: (name: string) => `Add ${name} to quick access`,
    categoriesOf: (name: string) => `Categories for ${name}`,
    categories: "Categories",
    remove: "Remove",
    removePrompt: "Remove?",
    removed: "Removed",
    noActions: "No actions yet",
    noActionsDetail: "The store has ready-made actions for the most common problems.",
    yourCategories: "Your categories",
    categoriesInfo: "A category with actions can be shared with a code, like a collection. Whoever gets it pastes the code in Import collection.",
    newCategory: "New category",
    newCategoryPlaceholder: "E.g.: Office PC",
    create: "Create",
    emptyCategory: "Empty. Use the Categories menu on each action to add some.",
    delete: "Delete",
    deletePrompt: "Delete category?",
    deleted: "Deleted",
  },
  "pt-BR": {
    nameRequired: "Dê um nome para a categoria.",
    nameTaken: "Já existe uma categoria com esse nome.",
    title: "Minhas ações",
    yours: "Suas ações",
    search: "Buscar nas suas ações",
    filter: "Filtrar por categoria",
    nothingFound: "Nada encontrado",
    noneActive: "Nenhuma ação ativa",
    nothingFoundDetail: "Tente outra palavra ou procure na loja.",
    noneActiveDetail: "Adicione ações pela loja ou ative as que você já tem.",
    openStore: "Abrir a loja",
    quick: "Acesso rápido",
    quickHint: "Arraste para mudar a ordem no início.",
    quickOrder: "Ordem do acesso rápido",
    quickEmpty: "Nenhuma ação no acesso rápido. Marque a estrela de uma ação abaixo.",
    manage: (n: number) => `Gerenciar (${n})`,
    addMore: "Adicionar mais",
    disabled: "Desativada: escondida do início e da lista acima",
    unfavorite: (name: string) => `Remover ${name} do acesso rápido`,
    favorite: (name: string) => `Adicionar ${name} ao acesso rápido`,
    categoriesOf: (name: string) => `Categorias de ${name}`,
    categories: "Categorias",
    remove: "Remover",
    removePrompt: "Remover?",
    removed: "Removida",
    noActions: "Nenhuma ação ainda",
    noActionsDetail: "A loja tem ações prontas para os problemas mais comuns.",
    yourCategories: "Suas categorias",
    categoriesInfo: "Uma categoria com ações pode ser compartilhada por um código, como uma coleção. Quem recebe cola o código em Importar coleção.",
    newCategory: "Nova categoria",
    newCategoryPlaceholder: "Ex.: PC do escritório",
    create: "Criar",
    emptyCategory: "Vazia. Use o menu Categorias de cada ação para adicionar.",
    delete: "Apagar",
    deletePrompt: "Apagar categoria?",
    deleted: "Apagada",
  },
  es: {
    nameRequired: "Ponle un nombre a la categoría.",
    nameTaken: "Ya existe una categoría con ese nombre.",
    title: "Mis acciones",
    yours: "Tus acciones",
    search: "Buscar en tus acciones",
    filter: "Filtrar por categoría",
    nothingFound: "No se encontró nada",
    noneActive: "Ninguna acción activa",
    nothingFoundDetail: "Prueba otra palabra o busca en la tienda.",
    noneActiveDetail: "Agrega acciones desde la tienda o activa las que ya tienes.",
    openStore: "Abrir la tienda",
    quick: "Acceso rápido",
    quickHint: "Arrastra para cambiar el orden en el inicio.",
    quickOrder: "Orden del acceso rápido",
    quickEmpty: "Ninguna acción en el acceso rápido. Marca la estrella de una acción abajo.",
    manage: (n: number) => `Administrar (${n})`,
    addMore: "Agregar más",
    disabled: "Desactivada: oculta del inicio y de la lista de arriba",
    unfavorite: (name: string) => `Quitar ${name} del acceso rápido`,
    favorite: (name: string) => `Agregar ${name} al acceso rápido`,
    categoriesOf: (name: string) => `Categorías de ${name}`,
    categories: "Categorías",
    remove: "Quitar",
    removePrompt: "¿Quitar?",
    removed: "Quitada",
    noActions: "Ninguna acción todavía",
    noActionsDetail: "La tienda tiene acciones listas para los problemas más comunes.",
    yourCategories: "Tus categorías",
    categoriesInfo: "Una categoría con acciones se puede compartir con un código, como una colección. Quien la recibe pega el código en Importar colección.",
    newCategory: "Nueva categoría",
    newCategoryPlaceholder: "Ej.: PC de la oficina",
    create: "Crear",
    emptyCategory: "Vacía. Usa el menú Categorías de cada acción para agregar.",
    delete: "Borrar",
    deletePrompt: "¿Borrar la categoría?",
    deleted: "Borrada",
  },
});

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
  const s = t();

  const enabled = useMemo(() => actions.filter(a => installedById[a.id]?.enabled), [installedById]);

  const filterOptions = useMemo(() => {
    const used = new Set(enabled.map(a => a.category));
    return [
      ...customCategories.map(c => ({ value: `custom:${c.id}`, label: c.name })),
      ...categories.filter(c => used.has(c.id)).map(c => ({ value: c.id, label: c.name })),
    ];
  }, [enabled, customCategories]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale());
    const selected = filter[0];
    const custom = selected?.startsWith("custom:") ? customCategories.find(c => `custom:${c.id}` === selected) : undefined;
    return enabled.filter(a => {
      if (custom && !custom.actionIds.includes(a.id)) return false;
      if (selected && !custom && a.category !== selected) return false;
      if (!q) return true;
      return [a.name, a.summary, ...a.tags].join(" ").toLocaleLowerCase(locale()).includes(q);
    });
  }, [enabled, query, filter, customCategories]);

  function createCategory(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError(s.nameRequired);
    if (customCategories.some(c => c.name.toLocaleLowerCase(locale()) === trimmed.toLocaleLowerCase(locale()))) return setError(s.nameTaken);
    dispatch({ type: "addCategory", category: { id: uid("cat"), name: trimmed, actionIds: [] } });
    setName("");
    setError(undefined);
  }

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <h1 className={page.title}>{s.title}</h1>
      </header>

      <section className={page.section} aria-labelledby="mine">
        <div className={page.sectionHead}>
          <h2 id="mine" className={page.sectionTitle}>
            {s.yours}
          </h2>
          <SearchField wrapperClassName={styles.search} hideLabel label={s.search} placeholder={s.search} value={query} onValueChange={setQuery} />
        </div>
        {filterOptions.length > 1 && <ChipGroup label={s.filter} options={filterOptions} value={filter} onValueChange={setFilter} multiple={false} />}
        {visible.length ? (
          <div className={page.grid}>
            {visible.map(action => (
              <ActionTile key={action.id} action={action} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={enabled.length ? s.nothingFound : s.noneActive}
            description={enabled.length ? s.nothingFoundDetail : s.noneActiveDetail}
            action={
              <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
                {s.openStore}
              </Button>
            }
          />
        )}
      </section>

      <section className={page.section} aria-labelledby="order">
        <div className={page.header}>
          <h2 id="order" className={page.sectionTitle}>
            {s.quick}
          </h2>
          <p className={page.sectionHint}>{s.quickHint}</p>
        </div>
        {favorites.length ? (
          <ReorderableList
            label={s.quickOrder}
            items={favorites.map(a => ({ id: a.id, title: a.name, detail: a.summary }))}
            onReorder={items => {
              const shown = new Set(items.map(i => i.id));
              dispatch({ type: "reorderFavorites", ids: [...items.map(i => i.id), ...favoriteIds.filter(id => !shown.has(id))] });
            }}
          />
        ) : (
          <p className={page.sectionHint}>{s.quickEmpty}</p>
        )}
      </section>

      <section className={page.section} aria-labelledby="installed">
        <div className={page.sectionHead}>
          <h2 id="installed" className={page.sectionTitle}>
            {s.manage(installed.length)}
          </h2>
          <a className={page.link} href={href({ name: "marketplace", tab: "acoes" })}>
            {s.addMore}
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
                    <span className={page.rowDetail}>{entry.enabled ? action.summary : s.disabled}</span>
                  </a>
                  <div className={page.rowActions}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-pressed={favorite}
                      aria-label={favorite ? s.unfavorite(action.name) : s.favorite(action.name)}
                      onClick={() => dispatch({ type: "toggleFavorite", id: action.id })}
                    >
                      <Star size={16} strokeWidth={1.75} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
                    </Button>
                    {customCategories.length > 0 && (
                      // O menu do Arc só aceita o texto visível: o grupo diz de qual ação são estas categorias.
                      <div role="group" aria-label={s.categoriesOf(action.name)}>
                        <DropdownMenu
                          label={s.categories}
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
                      label={s.remove}
                      prompt={s.removePrompt}
                      confirmLabel={s.remove}
                      doneLabel={s.removed}
                      onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title={s.noActions}
            description={s.noActionsDetail}
            action={<Button onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>{s.openStore}</Button>}
          />
        )}
      </section>

      <section className={page.section} aria-labelledby="categories">
        <TitleWithInfo
          id="categories"
          className={page.sectionTitle}
          title={s.yourCategories}
          info={s.categoriesInfo}
        />
        <form className={styles.form} onSubmit={createCategory}>
          <Input
            label={s.newCategory}
            placeholder={s.newCategoryPlaceholder}
            value={name}
            error={error}
            onChange={event => {
              setName(event.target.value);
              if (error) setError(undefined);
            }}
          />
          <Button type="submit" variant="secondary">
            <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" />
            {s.create}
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
                      : s.emptyCategory}
                  </span>
                </div>
                <div className={page.rowActions}>
                  {category.actionIds.length > 0 && <ShareCollectionButton name={category.name} actionIds={category.actionIds} />}
                  <ConfirmButton
                    label={s.delete}
                    prompt={s.deletePrompt}
                    confirmLabel={s.delete}
                    doneLabel={s.deleted}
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
