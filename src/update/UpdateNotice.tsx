import { Download, RefreshCw, RotateCcw, X } from "lucide-react";
import { dismissUpdatedNotice, downloadUpdate, installUpdate, useAppVersion, useUpdateState, type UpdateState } from "./updater";
import styles from "./UpdateNotice.module.css";

const percent = (s: Extract<UpdateState, { status: "downloading" }>) => (s.total ? Math.min(100, Math.round((s.received / s.total) * 100)) : null);

/** Aviso na barra lateral: aparece quando há algo a fazer com uma atualização, e logo depois de atualizar. */
export function UpdateNotice() {
  const state = useUpdateState();
  const { version, updatedFrom } = useAppVersion();

  if (updatedFrom && version && state.status !== "available" && state.status !== "downloading" && state.status !== "ready") {
    return (
      <div className={styles.notice} role="status">
        <span className={styles.text}>{`O Doable agora está na versão ${version}.`}</span>
        <button type="button" className={styles.close} aria-label="Fechar aviso" onClick={dismissUpdatedNotice}>
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    );
  }

  switch (state.status) {
    case "available":
      return (
        <button type="button" className={styles.pill} onClick={() => void downloadUpdate()} title={state.notes ?? undefined}>
          <Download size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className={styles.label}>
            <span>Atualizar</span>
            <span className={styles.sub}>{`Versão ${state.version} disponível`}</span>
          </span>
        </button>
      );
    case "downloading": {
      const p = percent(state);
      return (
        <div className={styles.pill} data-busy role="status" style={{ "--progress": `${p ?? 0}%` } as React.CSSProperties}>
          <RefreshCw size={16} strokeWidth={1.75} className={styles.spin} aria-hidden="true" />
          <span className={styles.label}>
            <span>{p === null ? "Atualizando" : `Atualizando ${p}%`}</span>
            <span className={styles.sub}>{`Baixando a versão ${state.version}`}</span>
          </span>
        </div>
      );
    }
    case "ready":
      return (
        <button type="button" className={styles.pill} data-ready onClick={() => void installUpdate()}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className={styles.label}>
            <span>Reiniciar</span>
            <span className={styles.sub}>{`Para usar a versão ${state.version}`}</span>
          </span>
        </button>
      );
    case "installing":
      return (
        <div className={styles.pill} data-busy role="status">
          <RefreshCw size={16} strokeWidth={1.75} className={styles.spin} aria-hidden="true" />
          <span className={styles.label}>Reiniciando…</span>
        </div>
      );
    case "error":
      if (state.during === "check") return null;
      return (
        <button type="button" className={styles.pill} data-error onClick={() => void (state.during === "download" ? downloadUpdate() : installUpdate())} title={state.message}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className={styles.label}>
            <span>Tentar atualizar de novo</span>
            <span className={styles.sub}>Não deu certo da última vez</span>
          </span>
        </button>
      );
    default:
      return null;
  }
}
