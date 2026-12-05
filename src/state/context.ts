import { createContext, useContext, useSyncExternalStore, type Dispatch } from "react";
import type { StoreAction } from "./reducer";
import { onStoreChange, store } from "./storeRef";
import type { AppState } from "./types";

export const StoreContext = createContext<{ state: AppState; dispatch: Dispatch<StoreAction> } | null>(null);

/** O estado inteiro: o componente renderiza de novo a cada mudança, inclusive a cada pedaço de texto do streaming. */
export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore precisa estar dentro de StoreProvider");
  return value;
}

/**
 * Só uma parte do estado: o componente renderiza de novo quando ela muda. `select` deve devolver algo que já está no
 * estado (`s => s.connection`), não um objeto novo a cada chamada.
 */
export function useStoreSelector<T>(select: (state: AppState) => T): T {
  return useSyncExternalStore(onStoreChange, () => select(store().get()));
}

/** Só o `dispatch`: não assina nada, então o componente não renderiza de novo quando o estado muda. */
export function useDispatch(): Dispatch<StoreAction> {
  return store().dispatch;
}
