import { BadgeCheck, Star } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { categoryById } from "@/data/catalog";
import type { Action } from "@/data/types";
import { formatInstalls, formatRating } from "@/lib/format";
import { href } from "@/lib/router";
import { useStore } from "@/state/context";
import { ActionIcon } from "./ActionIcon";
import styles from "./ActionCard.module.css";

/** Card de uma ação no marketplace. */
export function ActionCard({ action }: { action: Action }) {
  const { state, dispatch } = useStore();
  const installed = Boolean(state.installed[action.id]);

  return (
    <article className={styles.card}>
      <a className={styles.link} href={href({ name: "action", id: action.id })}>
        <span className={styles.head}>
          <ActionIcon name={action.icon} className={styles.icon} />
          {action.isNew && (
            <Badge tone="info" size="sm">
              Novo
            </Badge>
          )}
        </span>
        <span className={styles.name}>{action.name}</span>
        <span className={styles.summary}>{action.summary}</span>
      </a>
      <div className={styles.meta}>
        <span className={styles.publisher}>
          {action.publisher}
          {action.verified && <BadgeCheck size={14} strokeWidth={1.75} className={styles.verified} aria-label="Verificado" />}
        </span>
        <span className={styles.stats}>
          <Star size={13} strokeWidth={1.75} aria-hidden="true" />
          {formatRating(action.rating)} · {formatInstalls(action.installs)}
        </span>
        <span className={styles.category}>{categoryById.get(action.category)?.name}</span>
      </div>
      <div className={styles.footer}>
        {installed ? (
          <Button variant="secondary" size="sm" disabled>
            Instalada
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => dispatch({ type: "install", ids: [action.id] })}>
            Instalar
          </Button>
        )}
      </div>
    </article>
  );
}
