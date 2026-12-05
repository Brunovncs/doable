import { Download, RefreshCw, RotateCcw, X } from "lucide-react";
import { texts } from "@/i18n";
import { dismissUpdatedNotice, downloadUpdate, installUpdate, useAppVersion, useUpdateState, type UpdateState } from "./updater";
import styles from "./UpdateNotice.module.css";

const percent = (s: Extract<UpdateState, { status: "downloading" }>) => (s.total ? Math.min(100, Math.round((s.received / s.total) * 100)) : null);

const t = texts({
  en: {
    nowOn: (v: string) => `OpenDoo is now on version ${v}.`,
    close: "Close notice",
    update: "Update",
    available: (v: string) => `Version ${v} available`,
    updating: "Updating",
    updatingPercent: (p: number) => `Updating ${p}%`,
    downloading: (v: string) => `Downloading version ${v}`,
    restart: "Restart",
    toUse: (v: string) => `To use version ${v}`,
    restarting: "Restarting…",
    retry: "Try updating again",
    failed: "It didn't work last time",
  },
  "pt-BR": {
    nowOn: (v: string) => `O OpenDoo agora está na versão ${v}.`,
    close: "Fechar aviso",
    update: "Atualizar",
    available: (v: string) => `Versão ${v} disponível`,
    updating: "Atualizando",
    updatingPercent: (p: number) => `Atualizando ${p}%`,
    downloading: (v: string) => `Baixando a versão ${v}`,
    restart: "Reiniciar",
    toUse: (v: string) => `Para usar a versão ${v}`,
    restarting: "Reiniciando…",
    retry: "Tentar atualizar de novo",
    failed: "Não deu certo da última vez",
  },
  es: {
    nowOn: (v: string) => `OpenDoo ahora está en la versión ${v}.`,
    close: "Cerrar aviso",
    update: "Actualizar",
    available: (v: string) => `Versión ${v} disponible`,
    updating: "Actualizando",
    updatingPercent: (p: number) => `Actualizando ${p}%`,
    downloading: (v: string) => `Descargando la versión ${v}`,
    restart: "Reiniciar",
    toUse: (v: string) => `Para usar la versión ${v}`,
    restarting: "Reiniciando…",
    retry: "Intentar actualizar de nuevo",
    failed: "No funcionó la última vez",
  },
});

/** Aviso na barra lateral: aparece quando há algo a fazer com uma atualização, e logo depois de atualizar. */
export function UpdateNotice() {
  const state = useUpdateState();
  const { version, updatedFrom } = useAppVersion();
  const s = t();

  if (updatedFrom && version && state.status !== "available" && state.status !== "downloading" && state.status !== "ready") {
    return (
      <div className={styles.notice} role="status">
        <span className={styles.text}>{s.nowOn(version)}</span>
        <button type="button" className={styles.close} aria-label={s.close} onClick={dismissUpdatedNotice}>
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
            <span>{s.update}</span>
            <span className={styles.sub}>{s.available(state.version)}</span>
          </span>
        </button>
      );
    case "downloading": {
      const p = percent(state);
      return (
        <div className={styles.pill} data-busy role="status" style={{ "--progress": `${p ?? 0}%` } as React.CSSProperties}>
          <RefreshCw size={16} strokeWidth={1.75} className={styles.spin} aria-hidden="true" />
          <span className={styles.label}>
            <span>{p === null ? s.updating : s.updatingPercent(p)}</span>
            <span className={styles.sub}>{s.downloading(state.version)}</span>
          </span>
        </div>
      );
    }
    case "ready":
      return (
        <button type="button" className={styles.pill} data-ready onClick={() => void installUpdate()}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className={styles.label}>
            <span>{s.restart}</span>
            <span className={styles.sub}>{s.toUse(state.version)}</span>
          </span>
        </button>
      );
    case "installing":
      return (
        <div className={styles.pill} data-busy role="status">
          <RefreshCw size={16} strokeWidth={1.75} className={styles.spin} aria-hidden="true" />
          <span className={styles.label}>{s.restarting}</span>
        </div>
      );
    case "error":
      if (state.during === "check") return null;
      return (
        <button type="button" className={styles.pill} data-error onClick={() => void downloadUpdate()} title={state.message}>
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className={styles.label}>
            <span>{s.retry}</span>
            <span className={styles.sub}>{s.failed}</span>
          </span>
        </button>
      );
    default:
      return null;
  }
}
