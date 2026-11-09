import { Server } from "lucide-react";
import { TitleWithInfo } from "@/components/InfoTip";
import { UsageCard } from "@/components/UsageCard";
import { LocalSetup } from "@/components/local/LocalSetup";
import { UpdateSettings } from "@/update/UpdateSettings";
import { desktop } from "@/agent/bridge";
import { stopAllMcps, stopMcp } from "@/agent/mcps";
import { ConfirmMorph } from "@/components/arc/confirm-morph/confirm-morph";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { ThemeSwitch } from "@/components/arc/theme-switch/theme-switch";
import { mcpById } from "@/data/catalog";
import { installLine } from "@/data/prompt";
import { useStore } from "@/state/context";
import type { Settings as SettingsType } from "@/state/types";
import page from "./page.module.css";
import styles from "./Settings.module.css";

const accents: { value: SettingsType["accent"]; label: string }[] = [
  { value: "violet", label: "Violeta" },
  { value: "blue", label: "Azul" },
  { value: "green", label: "Verde" },
  { value: "coral", label: "Coral" },
  { value: "neutral", label: "Neutro" },
];

export function Settings() {
  const { state, dispatch } = useStore();

  return (
    <div className={`${page.stack} ${styles.narrow}`}>
      <header className={page.header}>
        <h1 className={page.title}>Configurações</h1>
      </header>

      <section className={page.section} aria-labelledby="exec">
        <TitleWithInfo id="exec" className={page.sectionTitle} title="Como as ações rodam" info="Cada botão do Doable é um prompt. Aqui você escolhe quem executa e quem paga." />
        <UsageCard showLinks />
      </section>

      {state.connection.mode === "local" && (
        <section className={page.section} aria-label="IA local">
          <LocalSetup />
        </section>
      )}

      <section className={page.section} aria-labelledby="mcps">
        <TitleWithInfo
          id="mcps"
          className={page.sectionTitle}
          title="MCPs instalados"
          info="O agente instala estes servidores quando uma ação precisa. Remover não desinstala nenhuma ação: o agente instala de novo quando for preciso."
        />
        {state.installedMcps.length ? (
          <div className={page.group}>
            {state.installedMcps.map(id => {
              const mcp = mcpById.get(id);
              if (!mcp) return null;
              return (
                <div key={id} className={page.row}>
                  <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                  <div className={page.rowMain}>
                    <span className={page.rowTitle}>{mcp.name}</span>
                    <code className={styles.command}>{installLine(mcp)}</code>
                  </div>
                  <ConfirmMorph
                    label="Remover"
                    prompt="Remover MCP?"
                    confirmLabel="Remover"
                    cancelLabel="Cancelar"
                    doneLabel="Removido"
                    onConfirm={() => {
                      dispatch({ type: "removeMcp", id });
                      // Um MCP de verdade também para de rodar; o pacote fica no cache do Doable para reinstalar rápido.
                      if (desktop && mcp.runtime) void stopMcp(id);
                    }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className={page.sectionHint}>Nenhum MCP instalado ainda.</p>
        )}
      </section>

      <UpdateSettings />

      <section className={page.section} aria-labelledby="appearance">
        <h2 id="appearance" className={page.sectionTitle}>
          Aparência
        </h2>
        <div className={page.group}>
          <div className={page.row}>
            <div className={page.rowMain}>
              <span id="theme-label" className={page.rowTitle}>
                Tema
              </span>
              <span className={page.rowDetail}>{state.settings.theme === "dark" ? "Escuro" : "Claro"}</span>
            </div>
            <ThemeSwitch
              theme={state.settings.theme}
              iconOnly
              label={state.settings.theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
              onThemeChange={next => dispatch({ type: "updateSettings", settings: { theme: next } })}
            />
          </div>
          <div className={page.row}>
            <div className={page.rowMain}>
              <span className={page.rowTitle}>Cor de destaque</span>
            </div>
            <SegmentedControl
              label="Cor de destaque"
              options={accents}
              value={state.settings.accent}
              onValueChange={value => dispatch({ type: "updateSettings", settings: { accent: value as SettingsType["accent"] } })}
            />
          </div>
        </div>
      </section>

      <section className={page.section} aria-labelledby="you">
        <h2 id="you" className={page.sectionTitle}>
          Você
        </h2>
        <div className={styles.field}>
          <Input
            label="Como devemos te chamar"
            description="Aparece na saudação da home."
            placeholder="Seu nome"
            value={state.settings.name}
            onChange={event => dispatch({ type: "updateSettings", settings: { name: event.target.value } })}
          />
        </div>
      </section>

      <section className={page.section} aria-labelledby="data">
        <TitleWithInfo
          id="data"
          className={page.sectionTitle}
          title="Dados da demonstração"
          info="Volta às ações, categorias e configurações iniciais, apaga o histórico e mostra a tela de boas-vindas de novo."
        />
        <div>
          <ConfirmMorph
            label="Restaurar demonstração"
            prompt="Restaurar tudo?"
            confirmLabel="Restaurar"
            cancelLabel="Cancelar"
            doneLabel="Restaurado"
            onConfirm={() => {
              dispatch({ type: "reset" });
              // Os MCPs de verdade saem da lista de instalados, então também param de rodar.
              if (desktop) void stopAllMcps();
            }}
          />
        </div>
      </section>
    </div>
  );
}
