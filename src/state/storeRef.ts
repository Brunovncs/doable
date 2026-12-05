import { load, reducer, type Loaded, type StoreAction } from "./reducer";
import type { AppState } from "./types";

/**
 * O estado do app, fora do React. As telas assinam pelo StoreProvider (store.tsx); os motores ao vivo leem daqui
 * entre uma renderização e outra, porque o loop dura vários segundos e precisa do estado atual a cada volta (MCPs
 * instalados, cancelamento). Cada ação passa pelo reducer uma vez só, e quem escuta é avisado na hora.
 */
let state: AppState | null = null;
let damaged: Loaded["damaged"] = null;
const listeners = new Set<(state: AppState) => void>();

function init(): AppState {
  const loaded = load();
  damaged = loaded.damaged;
  return loaded.state;
}

const get = () => (state ??= init());

/** O que não deu para aproveitar do salvo ao abrir (store.tsx guarda uma cópia antes de gravar por cima). */
export function loadDamage() {
  get();
  return damaged;
}

/** A cópia de segurança já foi guardada: dali em diante dá para gravar por cima do salvo. */
export function clearLoadDamage() {
  damaged = null;
}

function dispatch(action: StoreAction) {
  const next = reducer(get(), action);
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener(next);
}

const handle = { get, dispatch };

export const store = () => handle;

/** Avisa a cada mudança de estado, na hora, sem esperar a renderização. */
export function onStoreChange(listener: (state: AppState) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
