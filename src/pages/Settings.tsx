import { Server } from "lucide-react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { TitleWithInfo } from "@/components/InfoTip";
import { UsageCard } from "@/components/UsageCard";
import { LocalSetup } from "@/components/local/LocalSetup";
import { TechDetails } from "@/components/TechDetails";
import { UpdateSettings } from "@/update/UpdateSettings";
import { cloudKeyDelete, desktop } from "@/agent/bridge";
import { stopAllMcps, stopMcp } from "@/agent/mcps";
import { Input } from "@/components/arc/input/input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { ThemeSwitch } from "@/components/arc/theme-switch/theme-switch";
import { mcpById } from "@/data/catalog";
import { byokProviders, type CloudProvider } from "@/data/connections";
import { installLine } from "@/data/prompt";
import { useDispatch, useStoreSelector } from "@/state/context";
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

/** Todas as chaves que o Doable pode ter guardado no Gerenciador de Credenciais do Windows. */
const cloudProviders: CloudProvider[] = ["openrouter", ...byokProviders.map(p => p.value)];

export function Settings() {
  const mode = useStoreSelector(s => s.connection.mode);
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const settings = useStoreSelector(s => s.settings);
  const dispatch = useDispatch();

  return (
    <div className={`${page.stack} ${page.narrow}`}>
      <header className={page.header}>
        <h1 className={page.title}>Configurações</h1>
      </header>

      <section className={page.section} aria-labelledby="exec">
        <h2 id="exec" className={page.sectionTitle}>
          Sua IA
        </h2>
        <UsageCard />
      </section>

      {mode === "local" && (
        <section className={page.section} aria-label="IA local">
          <LocalSetup />
        </section>
      )}

      <section className={page.section} aria-labelledby="mcps">
        <TitleWithInfo
          id="mcps"
          className={page.sectionTitle}
          title="Ferramentas"
          info="As ferramentas que as suas ações já usaram. Remover não tira nenhuma ação: ela prepara a ferramenta de novo quando precisar."
        />
        {installedMcps.length ? (
          <div className={page.group}>
            {installedMcps.map(id => {
              const mcp = mcpById.get(id);
              if (!mcp) return null;
              return (
                <div key={id} className={page.row}>
                  <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                  <div className={page.rowMain}>
                    <span className={page.rowTitle}>{mcp.name}</span>
                    <span className={page.rowDetail}>{mcp.description}</span>
                    <TechDetails>
                      <code>{installLine(mcp)}</code>
                    </TechDetails>
                  </div>
                  <ConfirmButton
                    label="Remover"
                    prompt="Remover a ferramenta?"
                    confirmLabel="Remover"
                    doneLabel="Removido"
                    onConfirm={() => {
                      dispatch({ type: "removeMcp", id });
                      // Um MCP de verdade também para de rodar; o pacote fica no cache do Doable para reinstalar rápido.
                      void stopMcp(id);
                    }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className={page.sectionHint}>Nenhuma ainda. Elas aparecem aqui quando uma ação usa.</p>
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
              <span className={page.rowDetail}>{settings.theme === "dark" ? "Escuro" : "Claro"}</span>
            </div>
            <ThemeSwitch
              theme={settings.theme}
              iconOnly
              label={settings.theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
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
              value={settings.accent}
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
            description="Aparece na saudação do início."
            placeholder="Seu nome"
            value={settings.name}
            onChange={event => dispatch({ type: "updateSettings", settings: { name: event.target.value } })}
          />
        </div>
      </section>

      <section className={page.section} aria-labelledby="reset">
        <div className={page.header}>
          <h2 id="reset" className={page.sectionTitle}>
            Recomeçar do zero
          </h2>
          <p className={page.sectionHint}>
            Desconecta a IA, apaga as chaves de API guardadas no Windows, o histórico e as suas categorias, e volta as ações e as configurações ao início.
          </p>
        </div>
        <div>
          <ConfirmButton
            label="Recomeçar"
            prompt="Apagar tudo, até as chaves de API?"
            confirmLabel="Recomeçar"
            doneLabel="Pronto"
            onConfirm={() => {
              dispatch({ type: "reset" });
              // As ferramentas saem da lista de instaladas, então também param de rodar. As chaves ficam no cofre do
              // Windows, fora do estado: sem apagar lá, "do zero" deixaria a chave da pessoa guardada.
              if (desktop) {
                void stopAllMcps();
                for (const provider of cloudProviders) void cloudKeyDelete(provider).catch(() => undefined);
              }
            }}
          />
        </div>
      </section>
    </div>
  );
}
