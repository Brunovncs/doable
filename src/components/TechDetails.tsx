import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { tr } from "@/i18n";
import styles from "./TechDetails.module.css";

/** Comandos, versões e caminhos: fechado por padrão. Quem programa abre; quem não programa nem precisa ver. */
export function TechDetails({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <details className={[styles.details, className].filter(Boolean).join(" ")}>
      <summary className={styles.summary}>
        <ChevronRight size={14} strokeWidth={1.75} className={styles.chevron} aria-hidden="true" />
        {label ?? tr("Technical details", "Detalhes técnicos", "Detalles técnicos")}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
