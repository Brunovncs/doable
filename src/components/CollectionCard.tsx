import { Button } from "@/components/arc/button/button";
import { actionById } from "@/data/catalog";
import type { Collection } from "@/data/types";
import { href } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import { store } from "@/state/storeRef";
import { ActionIcon } from "./ActionIcon";
import styles from "./CollectionCard.module.css";

export function CollectionCard({ collection }: { collection: Collection }) {
  const installed = useStoreSelector(s => s.installed);
  // Só o que existe no catálogo conta: um id que saiu do Doable não aparece, não é instalado e não entra no total.
  const items = collection.actionIds.map(id => actionById.get(id)).filter(a => a !== undefined);
  const missing = items.filter(a => !installed[a.id]).map(a => a.id);

  return (
    <article className={styles.card}>
      <a className={styles.link} href={href({ name: "collection", id: collection.id })}>
        <span className={styles.name}>{collection.name}</span>
        <span className={styles.description}>{collection.description}</span>
        <span className={styles.meta}>
          {items.length === 1 ? "1 ação" : `${items.length} ações`}
        </span>
      </a>
      <ul className={styles.list} aria-label={`Ações de ${collection.name}`}>
        {items.map(action => (
          <li key={action.id} className={styles.item}>
            <ActionIcon name={action.icon} size={16} className={styles.icon} />
            {action.name}
          </li>
        ))}
      </ul>
      <div className={styles.footer}>
        <Button variant="secondary" size="sm" disabled={missing.length === 0} onClick={() => store().dispatch({ type: "install", ids: missing })}>
          {missing.length === 0 ? "Coleção adicionada" : missing.length === items.length ? "Adicionar coleção" : `Adicionar ${missing.length} que faltam`}
        </Button>
      </div>
    </article>
  );
}
