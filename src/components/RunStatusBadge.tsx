import { Badge } from "@/components/arc/badge/badge";
import { texts } from "@/i18n";
import type { RunStatus } from "@/state/types";

const t = texts({
  en: { running: "In progress", waiting: "Waiting for you", done: "Done", cancelled: "Canceled", interrupted: "Interrupted", blocked: "Blocked", failed: "Failed" },
  "pt-BR": { running: "Em andamento", waiting: "Aguardando você", done: "Concluída", cancelled: "Cancelada", interrupted: "Interrompida", blocked: "Bloqueada", failed: "Falhou" },
  es: { running: "En curso", waiting: "Esperándote", done: "Completada", cancelled: "Cancelada", interrupted: "Interrumpida", blocked: "Bloqueada", failed: "Falló" },
});

const tones: Record<RunStatus, "neutral" | "success" | "info" | "warning" | "danger"> = {
  running: "info",
  waiting: "warning",
  done: "success",
  cancelled: "neutral",
  interrupted: "neutral",
  blocked: "warning",
  failed: "danger",
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  return (
    <Badge tone={tones[status]} size="sm" dot>
      {t()[status]}
    </Badge>
  );
}
