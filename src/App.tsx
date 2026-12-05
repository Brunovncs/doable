import { useState } from "react";
import { Shell } from "@/components/Shell";
import { useRoute } from "@/lib/router";
import { ActionDetail } from "@/pages/ActionDetail";
import { CollectionDetail } from "@/pages/CollectionDetail";
import { Connect } from "@/pages/Connect";
import { History } from "@/pages/History";
import { Home } from "@/pages/Home";
import { Library } from "@/pages/Library";
import { Marketplace } from "@/pages/Marketplace";
import { RunPage } from "@/pages/RunPage";
import { Settings } from "@/pages/Settings";
import { Welcome } from "@/pages/Welcome";
import { useStoreSelector } from "@/state/context";
import { useAutoUpdate } from "@/update/updater";

export function App() {
  const route = useRoute();
  const checkUpdates = useStoreSelector(s => s.settings.checkUpdates);
  const onboarded = useStoreSelector(s => s.onboarded);
  const noMode = useStoreSelector(s => s.connection.mode === null);
  useAutoUpdate(checkUpdates);

  // Sem nenhuma opção escolhida, o app abre na configuração. Decidido uma vez ao abrir: uma conta que caiu no meio
  // do uso aparece na barra lateral, sem tirar a pessoa de onde está.
  // A tela fica até ela mesma terminar: conectar já marca a configuração como feita, e ela ainda sugere o primeiro uso.
  const [setup, setSetup] = useState(() => noMode || !onboarded);
  if (setup || !onboarded) return <Welcome onDone={() => setSetup(false)} />;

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
    </Shell>
  );
}
