import { Button } from "@/components/arc/button/button";
import { actionById } from "@/data/catalog";
import type { Collection } from "@/data/types";
import { formatInstalls } from "@/lib/format";
import { href } from "@/lib/router";
import { useStore } from "@/state/context";
import { ActionIcon } from "./ActionIcon";
import styles from "./CollectionCard.module.css";

export function CollectionCard({ collection }: { collection: Collection }) {
  const { state, dispatch } = useStore();
  const items = collection.actionIds.map(id => actionById.get(id)).filter(a => a !== undefined);
  const missing = collection.actionIds.filter(id => !state.installed[id]);

  return (
    <article className={styles.card}>
      <a className={styles.link} href={href({ name: "collection", id: collection.id })}>
        <span className={styles.name}>{collection.name}</span>
        <span className={styles.description}>{collection.description}</span>
        <span className={styles.meta}>
          por {collection.author} · {collection.actionIds.length} ações · {formatInstalls(collection.installs)}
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
        <Button variant="secondary" size="sm" disabled={missing.length === 0} onClick={() => dispatch({ type: "install", ids: missing })}>
          {missing.length === 0 ? "Coleção instalada" : missing.length === collection.actionIds.length ? "Instalar coleção" : `Instalar ${missing.length} que faltam`}
        </Button>
      </div>
    </article>
  );
}
