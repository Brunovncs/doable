import { useEffect, useRef, type ReactNode } from "react";
import { History, House, LayoutGrid, Settings, Store } from "lucide-react";
import { ThemeSwitch } from "@/components/arc/theme-switch/theme-switch";
import { href, type Route } from "@/lib/router";
import { useStore } from "@/state/context";
import { shortVia, usageSummary } from "@/state/metering";
import { UpdateNotice } from "@/update/UpdateNotice";
import styles from "./Shell.module.css";

const nav = [
  { route: { name: "home" } as Route, label: "Início", short: "Início", icon: House, match: ["home"] },
  { route: { name: "marketplace", tab: "acoes" } as Route, label: "Marketplace", short: "Loja", icon: Store, match: ["marketplace", "action", "collection"] },
  { route: { name: "library" } as Route, label: "Minhas ações", short: "Ações", icon: LayoutGrid, match: ["library"] },
  { route: { name: "history" } as Route, label: "Histórico", short: "Histórico", icon: History, match: ["history", "run"] },
  { route: { name: "settings" } as Route, label: "Configurações", short: "Ajustes", icon: Settings, match: ["settings", "connect", "plans"] },
];

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { state, dispatch } = useStore();
  const main = useRef<HTMLElement>(null);
  const running = state.runs.filter(r => r.status === "running" || r.status === "waiting").length;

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
            <span className={styles.brandName}>Doable</span>
            <span className={styles.tagline}>Make anything doable</span>
          </span>
        </a>

        <nav className={styles.nav} aria-label="Principal">
          {nav.map(item => {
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
                  <span className={styles.count} aria-label={`${running} em andamento`}>
                    {running}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        <div className={styles.update}>
          <UpdateNotice />
        </div>

        <div className={styles.footer}>
          <a className={styles.agent} href={href({ name: "connect" })} aria-current={route.name === "connect" ? "page" : undefined}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.agentText}>
              <span className={styles.agentName}>{shortVia(state.connection)}</span>
              {usageSummary(state.connection) && <span className={styles.agentStatus}>{usageSummary(state.connection)}</span>}
            </span>
          </a>
          <ThemeSwitch
            theme={state.settings.theme}
            iconOnly
            label="Alternar tema"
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
