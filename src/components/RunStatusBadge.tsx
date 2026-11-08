import { Badge } from "@/components/arc/badge/badge";
import type { RunStatus } from "@/state/types";

const labels: Record<RunStatus, { text: string; tone: "neutral" | "success" | "info" | "warning" | "danger" }> = {
  running: { text: "Em andamento", tone: "info" },
  waiting: { text: "Aguardando você", tone: "warning" },
  done: { text: "Concluída", tone: "success" },
  cancelled: { text: "Cancelada", tone: "neutral" },
  interrupted: { text: "Interrompida", tone: "neutral" },
  blocked: { text: "Bloqueada", tone: "warning" },
  failed: { text: "Falhou", tone: "danger" },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const { text, tone } = labels[status];
  return (
    <Badge tone={tone} size="sm" dot>
      {text}
    </Badge>
  );
}
