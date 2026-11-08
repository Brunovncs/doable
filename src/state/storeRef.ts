import type { Dispatch } from "react";
import type { StoreAction } from "./reducer";
import type { AppState } from "./types";

/**
 * Acesso ao estado fora do React, para o agente local: o loop dura vários segundos e precisa ler o estado atual
 * (MCPs instalados, cancelamento) a cada volta, não o da renderização em que começou.
 */
let current: { get: () => AppState; dispatch: Dispatch<StoreAction> } | null = null;

export function bindStore(get: () => AppState, dispatch: Dispatch<StoreAction>) {
  current = { get, dispatch };
}

export function store() {
  if (!current) throw new Error("Store ainda não montado");
  return current;
}
