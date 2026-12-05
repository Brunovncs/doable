import { memo } from "react";
import { Info, Star } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import type { Action } from "@/data/types";
import { texts } from "@/i18n";
import { navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useStoreSelector } from "@/state/context";
import { store } from "@/state/storeRef";
import { ActionIcon } from "./ActionIcon";
import styles from "./ActionTile.module.css";

const t = texts({
  en: {
    unfavorite: "Remove from quick access",
    favorite: "Add to quick access",
    unfavoriteNamed: (name: string) => `Remove ${name} from quick access`,
    favoriteNamed: (name: string) => `Add ${name} to quick access`,
    details: "Details",
    detailsNamed: (name: string) => `Details for ${name}`,
  },
  "pt-BR": {
    unfavorite: "Remover do acesso rápido",
    favorite: "Adicionar ao acesso rápido",
    unfavoriteNamed: (name: string) => `Remover ${name} do acesso rápido`,
    favoriteNamed: (name: string) => `Adicionar ${name} ao acesso rápido`,
    details: "Detalhes",
    detailsNamed: (name: string) => `Detalhes de ${name}`,
  },
  es: {
    unfavorite: "Quitar del acceso rápido",
    favorite: "Agregar al acceso rápido",
    unfavoriteNamed: (name: string) => `Quitar ${name} del acceso rápido`,
    favoriteNamed: (name: string) => `Agregar ${name} al acceso rápido`,
    details: "Detalles",
    detailsNamed: (name: string) => `Detalles de ${name}`,
  },
});

/** Um botão da home: clicar entrega as instruções da ação à IA. Memorizado: a home renderiza de novo a cada pedaço
 *  de texto de uma execução ao vivo, e o ladrilho só depende da ação e de ser favorito. */
export const ActionTile = memo(function ActionTile({ action, size = "md" }: { action: Action; size?: "md" | "lg" }) {
  const { runAction } = useCommands();
  const favorite = useStoreSelector(s => s.favorites.includes(action.id));
  const s = t();

  return (
    <div className={styles.tile} data-size={size}>
      <button type="button" className={styles.main} onClick={() => runAction(action.id)}>
        <ActionIcon name={action.icon} size={size === "lg" ? 24 : 20} className={styles.icon} />
        <span className={styles.name}>{action.name}</span>
        <span className={styles.summary}>{action.summary}</span>
      </button>
      <div className={styles.tools}>
        <Tooltip content={favorite ? s.unfavorite : s.favorite}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={favorite ? s.unfavoriteNamed(action.name) : s.favoriteNamed(action.name)}
            aria-pressed={favorite}
            onClick={() => store().dispatch({ type: "toggleFavorite", id: action.id })}
          >
            <Star size={16} strokeWidth={1.75} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content={s.details}>
          <Button variant="ghost" size="sm" aria-label={s.detailsNamed(action.name)} onClick={() => navigate({ name: "action", id: action.id })}>
            <Info size={16} strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>
    </div>
  );
});
