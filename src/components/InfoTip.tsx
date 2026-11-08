import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import styles from "./InfoTip.module.css";

/** Botão (i) que abre uma explicação curta. Abre no clique, então funciona no toque e no teclado. */
export function InfoTip({ children, label = "Mais informações" }: { children: ReactNode; label?: string }) {
  return (
    <Popover>
      <PopoverTrigger className={styles.trigger} aria-label={label}>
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
      <InfoTip label={typeof title === "string" ? `Sobre: ${title}` : undefined}>{info}</InfoTip>
    </div>
  );
}
