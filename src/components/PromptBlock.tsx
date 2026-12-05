import { useId, useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { CopyButton } from "./CopyButton";
import styles from "./PromptBlock.module.css";

/**
 * O texto que um botão entrega ao agente. Quebra as linhas (é prosa, não código) e, com `maxLines`, um prompt longo
 * começa recolhido.
 */
export function PromptBlock({ text, maxLines }: { text: string; maxLines?: number }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const collapsible = maxLines !== undefined && text.split("\n").length > maxLines;
  const collapsed = collapsible && !expanded;

  return (
    <figure className={styles.block}>
      <div className={styles.header}>
        <CopyButton value={text} label="Copiar instruções" variant="ghost" />
      </div>
      <pre id={id} className={styles.text} data-collapsed={collapsed || undefined} style={collapsible ? ({ "--lines": maxLines } as CSSProperties) : undefined}>
        {text}
      </pre>
      {collapsible && (
        <button type="button" className={styles.expand} aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(v => !v)}>
          {expanded ? "Mostrar menos" : "Mostrar tudo"}
          <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={expanded} aria-hidden="true" />
        </button>
      )}
    </figure>
  );
}
