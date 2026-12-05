import { memo } from "react";
import { BadgeCheck } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { categoryById } from "@/data/catalog";
import type { Action } from "@/data/types";
import { texts } from "@/i18n";
import { href } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import { store } from "@/state/storeRef";
import { ActionIcon } from "./ActionIcon";
import styles from "./ActionCard.module.css";

const t = texts({
  en: { verified: "Verified", added: "Added", add: "Add" },
  "pt-BR": { verified: "Verificado", added: "Adicionada", add: "Adicionar" },
  es: { verified: "Verificado", added: "Agregada", add: "Agregar" },
});

/** Card de uma ação na loja. Memorizado pelo mesmo motivo do ActionTile. */
export const ActionCard = memo(function ActionCard({ action }: { action: Action }) {
  const installed = useStoreSelector(s => Boolean(s.installed[action.id]));
  const s = t();

  return (
    <article className={styles.card}>
      <a className={styles.link} href={href({ name: "action", id: action.id })}>
        <span className={styles.head}>
          <ActionIcon name={action.icon} className={styles.icon} />
        </span>
        <span className={styles.name}>{action.name}</span>
        <span className={styles.summary}>{action.summary}</span>
      </a>
      <div className={styles.meta}>
        <span className={styles.publisher}>
          {action.publisher}
          {action.verified && <BadgeCheck size={14} strokeWidth={1.75} className={styles.verified} aria-label={s.verified} />}
        </span>
        <span className={styles.category}>{categoryById.get(action.category)?.name}</span>
      </div>
      <div className={styles.footer}>
        {installed ? (
          <Button variant="secondary" size="sm" disabled>
            {s.added}
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => store().dispatch({ type: "install", ids: [action.id] })}>
            {s.add}
          </Button>
        )}
      </div>
    </article>
  );
});
