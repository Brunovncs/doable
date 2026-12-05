import { RefreshCw } from "lucide-react";
import { desktop } from "@/agent/bridge";
import { Button } from "@/components/arc/button/button";
import { Switch } from "@/components/arc/switch/switch";
import { TitleWithInfo } from "@/components/InfoTip";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "@/pages/page.module.css";
import { canCheck, checkForUpdate, downloadUpdate, installUpdate, useAppVersion, useUpdateState, type UpdateState } from "./updater";
import styles from "./UpdateSettings.module.css";

function statusLine(state: UpdateState, version: string | null): string {
  switch (state.status) {
    case "checking":
      return "Verificando…";
    case "upToDate":
      return version ? `A ${version} é a versão mais recente.` : "Você está na versão mais recente.";
    case "available":
      return `A versão ${state.version} está disponível.`;
    case "downloading":
      return `Baixando a versão ${state.version}…`;
    case "ready":
      return `A versão ${state.version} está pronta. Reinicie o Doable para usar.`;
    case "installing":
      return "Reiniciando para atualizar…";
    case "error":
      return state.during === "check" ? `Não foi possível verificar: ${state.message}` : `Não foi possível atualizar: ${state.message}`;
    default:
      return version ? `Você está usando o Doable ${version}.` : "";
  }
}

/** Seção "Atualizações" das configurações. */
export function UpdateSettings() {
  const checkUpdates = useStoreSelector(s => s.settings.checkUpdates);
  const dispatch = useDispatch();
  const state = useUpdateState();
  const { version } = useAppVersion();
  if (!desktop) return null;

  return (
    <section className={page.section} aria-labelledby="updates">
      <TitleWithInfo
        id="updates"
        className={page.sectionTitle}
        title="Atualizações"
        info="O Doable procura versão nova ao abrir e a cada 30 minutos, sem enviar nada sobre você. Só instala atualizações assinadas pelo Doable."
      />
      <div className={page.group}>
        <div className={page.row}>
          <div className={page.rowMain}>
            <span className={page.rowTitle}>Procurar atualizações</span>
            <span className={page.rowDetail}>{statusLine(state, version)}</span>
          </div>
          <Switch checked={checkUpdates} onCheckedChange={on => dispatch({ type: "updateSettings", settings: { checkUpdates: on } })} aria-label="Procurar atualizações" />
        </div>
        {state.status === "available" && state.notes && (
          <div className={page.row}>
            <p className={styles.notes}>{state.notes}</p>
          </div>
        )}
      </div>
      <div className={styles.actions}>
        {state.status === "available" && <Button onClick={() => void downloadUpdate()}>Atualizar para a {state.version}</Button>}
        {state.status === "ready" && <Button onClick={() => void installUpdate()}>Reiniciar e atualizar</Button>}
        {state.status === "error" && state.during !== "check" && <Button onClick={() => void downloadUpdate()}>Tentar de novo</Button>}
        <Button variant="secondary" loading={state.status === "checking"} disabled={!canCheck(state) && state.status !== "checking"} onClick={() => void checkForUpdate(true)}>
          <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
          Verificar agora
        </Button>
      </div>
    </section>
  );
}
