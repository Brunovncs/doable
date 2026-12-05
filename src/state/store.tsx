import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { StoreContext, useStoreSelector } from "./context";
import { startPersisting } from "./persist";
import { onStoreChange, store } from "./storeRef";

export function StoreProvider({ children }: { children: ReactNode }) {
  const { get, dispatch } = store();
  const state = useSyncExternalStore(onStoreChange, get);
  const value = useMemo(() => ({ state, dispatch }), [state, dispatch]);
  const theme = useStoreSelector(s => s.settings.theme);
  const accent = useStoreSelector(s => s.settings.accent);

  useEffect(startPersisting, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accent;
  }, [theme, accent]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
