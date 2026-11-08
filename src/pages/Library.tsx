import { useState, type FormEvent } from "react";
import { Check, FolderPlus, Star } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { TitleWithInfo } from "@/components/InfoTip";
import { ShareCollectionButton } from "@/components/ShareCollection";
import { Button } from "@/components/arc/button/button";
import { ConfirmMorph } from "@/components/arc/confirm-morph/confirm-morph";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { Input } from "@/components/arc/input/input";
import { ReorderableList } from "@/components/arc/reorderable-list/reorderable-list";
import { Switch } from "@/components/arc/switch/switch";
import { actionById, actions } from "@/data/catalog";
import type { Action } from "@/data/types";
import { href, navigate } from "@/lib/router";
import { uid } from "@/sim/script";
import { useStore } from "@/state/context";
import page from "./page.module.css";
import styles from "./Library.module.css";

export function Library() {
  const { state, dispatch } = useStore();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const installed = actions.filter(a => state.installed[a.id]);
  const favorites = state.favorites.map(id => actionById.get(id)).filter((a): a is Action => Boolean(a));

  function createCategory(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Dê um nome para a categoria.");
    if (state.customCategories.some(c => c.name.toLocaleLowerCase("pt-BR") === trimmed.toLocaleLowerCase("pt-BR"))) return setError("Já existe uma categoria com esse nome.");
    dispatch({ type: "addCategory", category: { id: uid("cat"), name: trimmed, actionIds: [] } });
    setName("");
    setError(undefined);
  }

  return (
    <div className={page.stack}>
      <header className={page.header}>
        <h1 className={page.title}>Minhas ações</h1>
        <p className={page.lead}>Escolha o que aparece na sua home, em que ordem, e agrupe do seu jeito.</p>
      </header>

      <section className={page.section} aria-labelledby="order">
        <div className={page.header}>
          <h2 id="order" className={page.sectionTitle}>
            Acesso rápido
          </h2>
          <p className={page.sectionHint}>Arraste para mudar a ordem dos botões grandes da home.</p>
        </div>
        {favorites.length ? (
          <div className={styles.reorder}>
            <ReorderableList
              label="Ordem do acesso rápido"
              items={favorites.map(a => ({ id: a.id, title: a.name, detail: a.summary }))}
              onReorder={items => dispatch({ type: "reorderFavorites", ids: items.map(i => i.id) })}
            />
          </div>
        ) : (
          <p className={page.sectionHint}>Nenhuma ação no acesso rápido. Use a estrela abaixo para adicionar.</p>
        )}
      </section>

      <section className={page.section} aria-labelledby="installed">
        <div className={page.sectionHead}>
          <h2 id="installed" className={page.sectionTitle}>
            Instaladas ({installed.length})
          </h2>
          <a className={page.link} href={href({ name: "marketplace", tab: "acoes" })}>
            Instalar mais
          </a>
        </div>
        {installed.length ? (
          <div className={page.group}>
            {installed.map(action => {
              const entry = state.installed[action.id]!;
              const favorite = state.favorites.includes(action.id);
              const switchId = `enabled-${action.id}`;
              return (
                <div key={action.id} className={page.row} data-disabled={!entry.enabled || undefined}>
                  <ActionIcon name={action.icon} className={page.rowIcon} />
                  <a className={`${page.rowMain} ${styles.rowLink}`} href={href({ name: "action", id: action.id })}>
                    <span id={`${switchId}-label`} className={page.rowTitle}>
                      {action.name}
                    </span>
                    <span className={page.rowDetail}>{entry.enabled ? action.summary : "Desativada: não aparece na home"}</span>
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
                    {state.customCategories.length > 0 && (
                      <DropdownMenu
                        label="Categorias"
                        items={state.customCategories.map(c => ({
                          label: c.name,
                          icon: c.actionIds.includes(action.id) ? <Check size={15} strokeWidth={2} /> : <span />,
                          onSelect: () => dispatch({ type: "toggleInCategory", categoryId: c.id, actionId: action.id }),
                        }))}
                      />
                    )}
                    <Switch
                      aria-labelledby={`${switchId}-label`}
                      checked={entry.enabled}
                      onCheckedChange={enabled => dispatch({ type: "setEnabled", id: action.id, enabled })}
                    />
                    <ConfirmMorph
                      label="Desinstalar"
                      prompt="Desinstalar?"
                      confirmLabel="Desinstalar"
                      cancelLabel="Cancelar"
                      doneLabel="Desinstalada"
                      onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="Nenhuma ação instalada"
            description="O marketplace tem ações prontas para os problemas mais comuns."
            action={<Button onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>Abrir marketplace</Button>}
          />
        )}
      </section>

      <section className={page.section} aria-labelledby="categories">
        <TitleWithInfo
          id="categories"
          className={page.sectionTitle}
          title="Suas categorias"
          info="Agrupe ações do seu jeito. Uma categoria com ações pode ser compartilhada como coleção, por link."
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
        </form>
        {state.customCategories.length > 0 && (
          <div className={page.group}>
            {state.customCategories.map(category => (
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
                  <ConfirmMorph
                    label="Apagar"
                    prompt="Apagar categoria?"
                    confirmLabel="Apagar"
                    cancelLabel="Cancelar"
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
