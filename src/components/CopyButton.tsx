import { Check, CircleAlert, Copy } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { useCopyFeedback } from "@/components/arc/lib/use-copy-feedback";
import { texts } from "@/i18n";
import styles from "./CopyButton.module.css";

const t = texts({
  en: { copy: "Copy", copied: "Copied", error: "Couldn't copy" },
  "pt-BR": { copy: "Copiar", copied: "Copiado", error: "Não deu para copiar" },
  es: { copy: "Copiar", copied: "Copiado", error: "No se pudo copiar" },
});

/** Botão de copiar no idioma do app: o do Arc responde "Copied" e não aceita outros textos. */
export function CopyButton({ value, label, iconOnly = false, variant = "secondary" }: { value: string; label?: string; iconOnly?: boolean; variant?: "secondary" | "ghost" }) {
  const { state, copy } = useCopyFeedback();
  const s = t();
  const name = label ?? s.copy;
  const text = state === "idle" ? name : s[state];
  const Icon = state === "copied" ? Check : state === "error" ? CircleAlert : Copy;
  return (
    <>
      <Button variant={variant} size="sm" aria-label={iconOnly ? name : undefined} title={iconOnly ? name : undefined} onClick={() => void copy(value)}>
        <Icon size={16} strokeWidth={1.75} className={styles.icon} data-state={state} aria-hidden="true" />
        {!iconOnly && text}
      </Button>
      <span className={styles.srOnly} role="status">
        {state === "idle" ? "" : text}
      </span>
    </>
  );
}
