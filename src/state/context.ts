import { createContext, useContext, type Dispatch } from "react";
import type { StoreAction } from "./reducer";
import type { AppState } from "./types";

export const StoreContext = createContext<{ state: AppState; dispatch: Dispatch<StoreAction> } | null>(null);

export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore precisa estar dentro de StoreProvider");
  return value;
}
