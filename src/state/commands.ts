import { useCallback } from "react";
import { actionHistory, chatHistory, driveLocalRun } from "@/agent/runner";
import { desktop } from "@/agent/bridge";
import { actionById } from "@/data/catalog";
import { buildPrompt } from "@/data/prompt";
import { navigate } from "@/lib/router";
import { actionScript, chatReply, followUpReply, uid } from "@/sim/script";
import { useStore } from "@/state/context";
import { describeVia, gate } from "./metering";
import { canResume } from "./runMachine";
import type { Run } from "./types";

type Body = Pick<Run, "messages" | "queue" | "engine"> & Partial<Pick<Run, "history">>;

/** Operações de alto nível usadas pelas telas. */
export function useCommands() {
  const { state, dispatch } = useStore();
  const { connection, installedMcps } = state;
  /** No app desktop, o modo IA local roda um modelo de verdade; no navegador continua simulado. */
  const live = desktop && connection.mode === "local";

  const start = useCallback(
    (base: Pick<Run, "actionId" | "title">, build: () => Body) => {
      const id = uid("run");
      const via = describeVia(connection);
      const action = base.actionId ? (actionById.get(base.actionId) ?? null) : null;
      const check = gate(connection, action);
      if (!check.ok) {
        dispatch({
          type: "startRun",
          run: { ...base, id, startedAt: Date.now(), status: "blocked", engine: "sim", via, costNote: "Não executada", queue: [], messages: [{ id: uid("limit"), kind: "limit", ...check.limit }] },
        });
      } else {
        const body = build();
        dispatch({ type: "consume", consumption: check.consumption });
        dispatch({ type: "startRun", run: { ...base, id, startedAt: Date.now(), status: "running", via, costNote: check.costNote, ...body } });
        if (body.engine === "local") void driveLocalRun(id);
      }
      navigate({ name: "run", id });
    },
    [connection, dispatch],
  );

  const runAction = useCallback(
    (actionId: string) => {
      const action = actionById.get(actionId);
      if (!action) return;
      start({ actionId, title: action.name }, () =>
        live
          ? { engine: "local", queue: [], messages: [{ id: uid("prompt"), kind: "prompt", text: buildPrompt(action) }], history: actionHistory(action) }
          : { engine: "sim", ...actionScript(action, installedMcps, connection.mode ?? "doable") },
      );
    },
    [start, live, installedMcps, connection.mode],
  );

  const askAgent = useCallback(
    (text: string) => {
      const title = text.length > 60 ? `${text.slice(0, 57)}...` : text;
      const user = { id: uid("user"), kind: "user" as const, text };
      start({ actionId: null, title }, () => (live ? { engine: "local", queue: [], messages: [user], history: chatHistory(text) } : { engine: "sim", messages: [user], queue: chatReply(text) }));
    },
    [start, live],
  );

  const sendFollowUp = useCallback(
    (runId: string, text: string) => {
      const run = state.runs.find(r => r.id === runId);
      if (!run || !canResume(run.status)) return;
      const history = run.engine === "local" ? run.history : undefined;
      // Uma conversa com a IA local só continua onde o modelo roda: no app desktop.
      if (run.engine === "local" && !(history && desktop)) return;
      const message = { id: uid("user"), kind: "user" as const, text };
      // Continuar a conversa também passa pelo gate: uma mensagem nova consome como um pedido no chat. Quem
      // responde é o motor em que a execução começou, então é ele que é conferido e cobrado, não o modo de agora.
      const check = gate(history ? { ...connection, mode: "local" } : connection, null);
      if (!check.ok) {
        dispatch({ type: "runAppend", runId, message });
        dispatch({ type: "runAppend", runId, message: { id: uid("limit"), kind: "limit", ...check.limit } });
        return;
      }
      dispatch({ type: "consume", consumption: check.consumption });
      if (history) {
        dispatch({ type: "runAppend", runId, message });
        dispatch({ type: "runEvent", runId, event: "resume" });
        dispatch({ type: "runPatch", runId, patch: { history: [...history, { role: "user", content: text }] } });
        void driveLocalRun(runId);
        return;
      }
      dispatch({ type: "followUp", runId, message, queue: followUpReply(text) });
    },
    [dispatch, state.runs, connection],
  );

  return { runAction, askAgent, sendFollowUp };
}
