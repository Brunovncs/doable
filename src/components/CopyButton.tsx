import { Check, CircleAlert, Copy } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { useCopyFeedback } from "@/components/arc/lib/use-copy-feedback";
import styles from "./CopyButton.module.css";

const feedback = { copied: "Copiado", error: "Não deu para copiar" } as const;

/** Botão de copiar em português: o do Arc responde "Copied" e não aceita outros textos. */
export function CopyButton({ value, label = "Copiar", iconOnly = false, variant = "secondary" }: { value: string; label?: string; iconOnly?: boolean; variant?: "secondary" | "ghost" }) {
  const { state, copy } = useCopyFeedback();
  const text = state === "idle" ? label : feedback[state];
  const Icon = state === "copied" ? Check : state === "error" ? CircleAlert : Copy;
  return (
    <>
      <Button variant={variant} size="sm" aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} onClick={() => void copy(value)}>
        <Icon size={16} strokeWidth={1.75} className={styles.icon} data-state={state} aria-hidden="true" />
        {!iconOnly && text}
      </Button>
      <span className={styles.srOnly} role="status">
        {state === "idle" ? "" : text}
      </span>
    </>
  );
}
