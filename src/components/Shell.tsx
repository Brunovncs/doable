import { useEffect, useRef, type ReactNode } from "react";
import { Cpu, History, House, KeyRound, LayoutGrid, Plug, Route as RouteIcon, Settings, Store } from "lucide-react";
import { AgentLogo } from "@/components/agents/AgentLogo";
import { UsageMenu } from "@/components/agents/UsageMenu";
import { ThemeSwitch } from "@/components/arc/theme-switch/theme-switch";
import { texts } from "@/i18n";
import { href, type Route } from "@/lib/router";
import { modeStatus } from "@/state/connection";
import { useDispatch, useStoreSelector } from "@/state/context";
import { isActive } from "@/state/runMachine";
import { useStorageWarning } from "@/state/persist";
import { agentById } from "@/data/agents";
import { shortVia } from "@/state/metering";
import type { Connection } from "@/state/types";
import { UpdateNotice } from "@/update/UpdateNotice";
import styles from "./Shell.module.css";

const t = texts({
  en: {
    home: "Home",
    store: "Store",
    library: "My actions",
    libraryShort: "Actions",
    history: "History",
    settings: "Settings",
    settingsShort: "Settings",
    tagline: "The AI that gets things done",
    main: "Main",
    running: (n: number) => `${n} in progress`,
    notConnected: "Not connected",
    toggleTheme: "Switch theme",
  },
  "pt-BR": {
    home: "Início",
    store: "Loja",
    library: "Minhas ações",
    libraryShort: "Ações",
    history: "Histórico",
    settings: "Configurações",
    settingsShort: "Ajustes",
    tagline: "A IA que resolve de verdade",
    main: "Principal",
    running: (n: number) => `${n} em andamento`,
    notConnected: "Não conectado",
    toggleTheme: "Alternar tema",
  },
  es: {
    home: "Inicio",
    store: "Tienda",
    library: "Mis acciones",
    libraryShort: "Acciones",
    history: "Historial",
    settings: "Configuración",
    settingsShort: "Ajustes",
    tagline: "La IA que de verdad resuelve",
    main: "Principal",
    running: (n: number) => `${n} en curso`,
    notConnected: "Sin conexión",
    toggleTheme: "Cambiar tema",
  },
});

const navItems = () => {
  const s = t();
  return [
    { route: { name: "home" } as Route, label: s.home, short: s.home, icon: House, match: ["home"] },
    { route: { name: "marketplace", tab: "acoes" } as Route, label: s.store, short: s.store, icon: Store, match: ["marketplace", "action", "collection"] },
    { route: { name: "library" } as Route, label: s.library, short: s.libraryShort, icon: LayoutGrid, match: ["library"] },
    { route: { name: "history" } as Route, label: s.history, short: s.history, icon: History, match: ["history", "run"] },
    { route: { name: "settings" } as Route, label: s.settings, short: s.settingsShort, icon: Settings, match: ["settings", "connect"] },
  ];
};

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  // Só o que a barra lateral mostra: assinar o estado inteiro a desenharia de novo a cada trecho do streaming.
  const connection = useStoreSelector(s => s.connection);
  const theme = useStoreSelector(s => s.settings.theme);
  const running = useStoreSelector(s => s.runs.filter(r => isActive(r.status)).length);
  const dispatch = useDispatch();
  const storageWarning = useStorageWarning();
  const main = useRef<HTMLElement>(null);
  const s = t();
  // Com uma IA conectada, o botão abre o uso do plano; sem ela, leva à tela de conectar.
  const agent = connection.mode === "external" && modeStatus(connection) === "ready" ? agentById.get(connection.external.agent) : undefined;

  const routeKey = `${route.name}:${"id" in route ? route.id : ""}`;
  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [routeKey]);

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <a className={styles.brand} href={href({ name: "home" })}>
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.brandText}>
            <span className={styles.brandName}>OpenDoo</span>
            <span className={styles.tagline}>{s.tagline}</span>
          </span>
        </a>

        <nav className={styles.nav} aria-label={s.main}>
          {navItems().map(item => {
            const active = item.match.includes(route.name);
            const Icon = item.icon;
            return (
              <a key={item.label} href={href(item.route)} className={styles.navItem} aria-current={active ? "page" : undefined}>
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                <span className={styles.navLabel}>{item.label}</span>
                <span className={styles.navShort} aria-hidden="true">
                  {item.short}
                </span>
                {item.route.name === "history" && running > 0 && (
                  <span className={styles.count} aria-label={s.running(running)}>
                    {running}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        <div className={styles.update}>
          <UpdateNotice />
          {storageWarning && (
            <p className={styles.storageWarning} role="status">
              {storageWarning}
            </p>
          )}
        </div>

        <div className={styles.footer}>
          {agent ? (
            <UsageMenu key={agent.id} agent={agent} className={styles.agent}>
              <ViaIcon connection={connection} />
              <span className={styles.agentName}>{shortVia(connection)}</span>
            </UsageMenu>
          ) : (
            <a
              className={styles.agent}
              href={href({ name: "connect" })}
              aria-current={route.name === "connect" ? "page" : undefined}
              data-ready={modeStatus(connection) === "ready"}
              title={modeStatus(connection) === "ready" ? undefined : s.notConnected}
            >
              <ViaIcon connection={connection} />
              <span className={styles.agentName}>{shortVia(connection)}</span>
            </a>
          )}
          <ThemeSwitch
            theme={theme}
            iconOnly
            label={s.toggleTheme}
            onThemeChange={next => dispatch({ type: "updateSettings", settings: { theme: next } })}
          />
        </div>
      </aside>

      <main ref={main} className={styles.main}>
        <div className={styles.page}>{children}</div>
      </main>
    </div>
  );
}

function ViaIcon({ connection }: { connection: Connection }) {
  const props = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;
  switch (connection.mode) {
    case "external":
      return <AgentLogo agent={agentById.get(connection.external.agent)!} size={22} />;
    case "local":
      return <Cpu {...props} />;
    case "openrouter":
      return <RouteIcon {...props} />;
    case "byok":
      return <KeyRound {...props} />;
    case null:
      return <Plug {...props} />;
  }
}
