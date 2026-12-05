import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { texts } from "@/i18n";
import styles from "./InfoTip.module.css";

const t = texts({
  en: { more: "More info", about: (title: string) => `About: ${title}` },
  "pt-BR": { more: "Mais informações", about: (title: string) => `Sobre: ${title}` },
  es: { more: "Más información", about: (title: string) => `Acerca de: ${title}` },
});

/** Botão (i) que abre uma explicação curta. Abre no clique, então funciona no toque e no teclado. */
export function InfoTip({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <Popover>
      <PopoverTrigger className={styles.trigger} aria-label={label ?? t().more}>
        <Info size={16} strokeWidth={1.75} aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className={styles.content}>{children}</PopoverContent>
    </Popover>
  );
}

/** Título com o (i) ao lado. */
export function TitleWithInfo({ as: Tag = "h2", id, className, title, info }: { as?: "h1" | "h2" | "h3" | "h4"; id?: string; className?: string; title: ReactNode; info: ReactNode }) {
  return (
    <div className={styles.row}>
      <Tag id={id} className={className}>
        {title}
      </Tag>
      <InfoTip label={typeof title === "string" ? t().about(title) : undefined}>{info}</InfoTip>
    </div>
  );
}
