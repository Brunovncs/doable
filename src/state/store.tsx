import { useEffect, useReducer, useRef, useState, type Dispatch, type ReactNode } from "react";
import { StoreContext } from "./context";
import { load, reducer, STORAGE_KEY, type StoreAction } from "./reducer";
import { bindStore, notifyStore } from "./storeRef";
import type { AppState, Run } from "./types";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, undefined, load);
  const latest = useRef(state);

  // O agente local lê o estado entre uma renderização e outra, então o ref acompanha cada ação na hora.
  const [dispatch] = useState<Dispatch<StoreAction>>(() => (action: StoreAction) => {
    latest.current = reducer(latest.current, action);
    rawDispatch(action);
    notifyStore(latest.current);
  });

  useEffect(() => {
    latest.current = state;
  }, [state]);

  useEffect(() => {
    bindStore(() => latest.current, dispatch);
  }, [dispatch]);

  usePersist(state);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = state.settings.theme;
    root.dataset.accent = state.settings.accent;
  }, [state.settings.theme, state.settings.accent]);

  useRunEngine(state.runs, dispatch);

  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>;
}

/** Grava no localStorage no máximo duas vezes por segundo: o streaming do modelo muda o estado a cada 60 ms. */
function usePersist(state: AppState) {
  const pending = useRef<AppState | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    pending.current = state;
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(pending.current));
      } catch {
        /* armazenamento indisponível: o app segue sem persistir */
      }
    }, 500);
  }, [state]);

  useEffect(() => {
    const flush = () => {
      try {
        if (pending.current) localStorage.setItem(STORAGE_KEY, JSON.stringify(pending.current));
      } catch {
        /* idem */
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);
}

/** Avança cada execução simulada no ritmo do seu roteiro, mesmo quando a tela da execução não está aberta. */
function useRunEngine(runs: Run[], dispatch: Dispatch<StoreAction>) {
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    for (const run of runs) {
      const head = run.queue[0];
      if (run.engine !== "sim" || run.status !== "running" || !head || timers.current.has(run.id)) continue;
      const timer = window.setTimeout(() => {
        timers.current.delete(run.id);
        dispatch({ type: "advance", runId: run.id });
      }, head.delay);
      timers.current.set(run.id, timer);
    }
    for (const [id, timer] of timers.current) {
      const run = runs.find(r => r.id === id);
      if (!run || run.status !== "running") {
        window.clearTimeout(timer);
        timers.current.delete(id);
      }
    }
  }, [runs, dispatch]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer);
      map.clear();
    };
  }, []);
}
