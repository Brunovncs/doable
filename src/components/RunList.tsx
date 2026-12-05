import { ChevronRight } from "lucide-react";
import { actionById } from "@/data/catalog";
import { formatWhen } from "@/lib/format";
import { href } from "@/lib/router";
import type { Run } from "@/state/types";
import page from "@/pages/page.module.css";
import { ActionIcon } from "./ActionIcon";
import { RunStatusBadge } from "./RunStatusBadge";

/** Execuções em linhas que levam à conversa. Usada no histórico e nos recentes da home. */
export function RunList({ runs, now }: { runs: Run[]; now: number }) {
  return (
    <div className={page.group}>
      {runs.map(run => {
        const action = run.actionId ? actionById.get(run.actionId) : undefined;
        return (
          <a key={run.id} className={`${page.row} ${page.rowLink}`} href={href({ name: "run", id: run.id })}>
            <ActionIcon name={action?.icon ?? "chat"} className={page.rowIcon} />
            <span className={page.rowMain}>
              <span className={page.rowTitle}>{run.title}</span>
              <span className={page.rowDetail}>{formatWhen(run.startedAt, now)}</span>
            </span>
            <RunStatusBadge status={run.status} />
            <ChevronRight size={16} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}
