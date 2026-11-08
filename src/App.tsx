import { Shell } from "@/components/Shell";
import { useRoute } from "@/lib/router";
import { ActionDetail } from "@/pages/ActionDetail";
import { CollectionDetail } from "@/pages/CollectionDetail";
import { Connect } from "@/pages/Connect";
import { History } from "@/pages/History";
import { Home } from "@/pages/Home";
import { Library } from "@/pages/Library";
import { Marketplace } from "@/pages/Marketplace";
import { Plans } from "@/pages/Plans";
import { RunPage } from "@/pages/RunPage";
import { Settings } from "@/pages/Settings";
import { Welcome } from "@/pages/Welcome";
import { useStore } from "@/state/context";
import { useAutoUpdate } from "@/update/updater";

export function App() {
  const route = useRoute();
  const { state } = useStore();
  useAutoUpdate(state.settings.checkUpdates);

  if (!state.onboarded) return <Welcome />;

  return (
    <Shell route={route}>
      {route.name === "home" && <Home />}
      {route.name === "marketplace" && <Marketplace tab={route.tab} />}
      {route.name === "action" && <ActionDetail key={route.id} id={route.id} />}
      {route.name === "collection" && <CollectionDetail key={route.id} id={route.id} />}
      {route.name === "run" && <RunPage key={route.id} id={route.id} />}
      {route.name === "library" && <Library />}
      {route.name === "history" && <History />}
      {route.name === "settings" && <Settings />}
      {route.name === "connect" && <Connect />}
      {route.name === "plans" && <Plans />}
    </Shell>
  );
}
