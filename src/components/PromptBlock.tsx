import { useId, useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { texts } from "@/i18n";
import { CopyButton } from "./CopyButton";
import styles from "./PromptBlock.module.css";

const t = texts({
  en: { copy: "Copy instructions", less: "Show less", all: "Show all" },
  "pt-BR": { copy: "Copiar instruções", less: "Mostrar menos", all: "Mostrar tudo" },
  es: { copy: "Copiar instrucciones", less: "Mostrar menos", all: "Mostrar todo" },
});

/**
 * O texto que um botão entrega ao agente. Quebra as linhas (é prosa, não código) e, com `maxLines`, um prompt longo
 * começa recolhido.
 */
export function PromptBlock({ text, maxLines }: { text: string; maxLines?: number }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const collapsible = maxLines !== undefined && text.split("\n").length > maxLines;
  const collapsed = collapsible && !expanded;
  const s = t();

  return (
    <figure className={styles.block}>
      <div className={styles.header}>
        <CopyButton value={text} label={s.copy} variant="ghost" />
      </div>
      <pre id={id} className={styles.text} data-collapsed={collapsed || undefined} style={collapsible ? ({ "--lines": maxLines } as CSSProperties) : undefined}>
        {text}
      </pre>
      {collapsible && (
        <button type="button" className={styles.expand} aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(v => !v)}>
          {expanded ? s.less : s.all}
          <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={expanded} aria-hidden="true" />
        </button>
      )}
    </figure>
  );
}
