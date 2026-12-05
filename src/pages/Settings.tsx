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
import { languages, lang, texts, type Lang } from "@/i18n";
import { chooseLanguage } from "@/i18n/language";
import { useDispatch, useStoreSelector } from "@/state/context";
import type { Settings as SettingsType } from "@/state/types";
import page from "./page.module.css";
import styles from "./Settings.module.css";

const t = texts({
  en: {
    title: "Settings",
    yourAi: "Your AI",
    localAi: "Local AI",
    tools: "Tools",
    toolsInfo: "The tools your actions have already used. Removing one doesn't remove any action: it sets the tool up again when needed.",
    remove: "Remove",
    removePrompt: "Remove the tool?",
    removed: "Removed",
    noTools: "None yet. They show up here when an action uses them.",
    language: "Language",
    languageDetail: "The language of the app, the actions and the AI's answers.",
    appearance: "Appearance",
    theme: "Theme",
    dark: "Dark",
    light: "Light",
    useLight: "Use light theme",
    useDark: "Use dark theme",
    accent: "Accent color",
    violet: "Violet",
    blue: "Blue",
    green: "Green",
    coral: "Coral",
    neutral: "Neutral",
    you: "You",
    nameLabel: "What should we call you",
    nameDetail: "Shows up in the greeting on the home screen.",
    namePlaceholder: "Your name",
    reset: "Start over",
    resetDetail: "Disconnects the AI, deletes the API keys saved in Windows, the history and your categories, and resets the actions and settings.",
    resetButton: "Start over",
    resetPrompt: "Delete everything, even the API keys?",
    done: "Done",
  },
  "pt-BR": {
    title: "Configurações",
    yourAi: "Sua IA",
    localAi: "IA local",
    tools: "Ferramentas",
    toolsInfo: "As ferramentas que as suas ações já usaram. Remover não tira nenhuma ação: ela prepara a ferramenta de novo quando precisar.",
    remove: "Remover",
    removePrompt: "Remover a ferramenta?",
    removed: "Removido",
    noTools: "Nenhuma ainda. Elas aparecem aqui quando uma ação usa.",
    language: "Idioma",
    languageDetail: "O idioma do app, das ações e das respostas da IA.",
    appearance: "Aparência",
    theme: "Tema",
    dark: "Escuro",
    light: "Claro",
    useLight: "Usar tema claro",
    useDark: "Usar tema escuro",
    accent: "Cor de destaque",
    violet: "Violeta",
    blue: "Azul",
    green: "Verde",
    coral: "Coral",
    neutral: "Neutro",
    you: "Você",
    nameLabel: "Como devemos te chamar",
    nameDetail: "Aparece na saudação do início.",
    namePlaceholder: "Seu nome",
    reset: "Recomeçar do zero",
    resetDetail: "Desconecta a IA, apaga as chaves de API guardadas no Windows, o histórico e as suas categorias, e volta as ações e as configurações ao início.",
    resetButton: "Recomeçar",
    resetPrompt: "Apagar tudo, até as chaves de API?",
    done: "Pronto",
  },
  es: {
    title: "Configuración",
    yourAi: "Tu IA",
    localAi: "IA local",
    tools: "Herramientas",
    toolsInfo: "Las herramientas que tus acciones ya usaron. Quitar una no quita ninguna acción: la acción vuelve a preparar la herramienta cuando la necesite.",
    remove: "Quitar",
    removePrompt: "¿Quitar la herramienta?",
    removed: "Quitada",
    noTools: "Ninguna todavía. Aparecen aquí cuando una acción las usa.",
    language: "Idioma",
    languageDetail: "El idioma de la app, de las acciones y de las respuestas de la IA.",
    appearance: "Apariencia",
    theme: "Tema",
    dark: "Oscuro",
    light: "Claro",
    useLight: "Usar tema claro",
    useDark: "Usar tema oscuro",
    accent: "Color de acento",
    violet: "Violeta",
    blue: "Azul",
    green: "Verde",
    coral: "Coral",
    neutral: "Neutro",
    you: "Tú",
    nameLabel: "Cómo debemos llamarte",
    nameDetail: "Aparece en el saludo del inicio.",
    namePlaceholder: "Tu nombre",
    reset: "Empezar de cero",
    resetDetail: "Desconecta la IA, borra las claves de API guardadas en Windows, el historial y tus categorías, y devuelve las acciones y la configuración al inicio.",
    resetButton: "Empezar de cero",
    resetPrompt: "¿Borrar todo, incluso las claves de API?",
    done: "Listo",
  },
});

const accents = (): { value: SettingsType["accent"]; label: string }[] => [
  { value: "violet", label: t().violet },
  { value: "blue", label: t().blue },
  { value: "green", label: t().green },
  { value: "coral", label: t().coral },
  { value: "neutral", label: t().neutral },
];

/** Todas as chaves que o OpenDoo pode ter guardado no Gerenciador de Credenciais do Windows. */
const cloudProviders: CloudProvider[] = ["openrouter", ...byokProviders.map(p => p.value)];

export function Settings() {
  const mode = useStoreSelector(s => s.connection.mode);
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const settings = useStoreSelector(s => s.settings);
  const dispatch = useDispatch();
  const s = t();

  return (
    <div className={`${page.stack} ${page.narrow}`}>
      <header className={page.header}>
        <h1 className={page.title}>{s.title}</h1>
      </header>

      <section className={page.section} aria-labelledby="exec">
        <h2 id="exec" className={page.sectionTitle}>
          {s.yourAi}
        </h2>
        <UsageCard />
      </section>

      {mode === "local" && (
        <section className={page.section} aria-label={s.localAi}>
          <LocalSetup />
        </section>
      )}

      <section className={page.section} aria-labelledby="mcps">
        <TitleWithInfo
          id="mcps"
          className={page.sectionTitle}
          title={s.tools}
          info={s.toolsInfo}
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
                    label={s.remove}
                    prompt={s.removePrompt}
                    confirmLabel={s.remove}
                    doneLabel={s.removed}
                    onConfirm={() => {
                      dispatch({ type: "removeMcp", id });
                      // Um MCP de verdade também para de rodar; o pacote fica no cache do OpenDoo para reinstalar rápido.
                      void stopMcp(id);
                    }}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <p className={page.sectionHint}>{s.noTools}</p>
        )}
      </section>

      <section className={page.section} aria-labelledby="language">
        <TitleWithInfo id="language" className={page.sectionTitle} title={s.language} info={s.languageDetail} />
        <div className={page.group}>
          <div className={page.row}>
            <SegmentedControl
              label={s.language}
              options={languages}
              value={lang()}
              onValueChange={value => chooseLanguage(value as Lang)}
            />
          </div>
        </div>
      </section>

      <UpdateSettings />

      <section className={page.section} aria-labelledby="appearance">
        <h2 id="appearance" className={page.sectionTitle}>
          {s.appearance}
        </h2>
        <div className={page.group}>
          <div className={page.row}>
            <div className={page.rowMain}>
              <span id="theme-label" className={page.rowTitle}>
                {s.theme}
              </span>
              <span className={page.rowDetail}>{settings.theme === "dark" ? s.dark : s.light}</span>
            </div>
            <ThemeSwitch
              theme={settings.theme}
              iconOnly
              label={settings.theme === "dark" ? s.useLight : s.useDark}
              onThemeChange={next => dispatch({ type: "updateSettings", settings: { theme: next } })}
            />
          </div>
          <div className={page.row}>
            <div className={page.rowMain}>
              <span className={page.rowTitle}>{s.accent}</span>
            </div>
            <SegmentedControl
              label={s.accent}
              options={accents()}
              value={settings.accent}
              onValueChange={value => dispatch({ type: "updateSettings", settings: { accent: value as SettingsType["accent"] } })}
            />
          </div>
        </div>
      </section>

      <section className={page.section} aria-labelledby="you">
        <h2 id="you" className={page.sectionTitle}>
          {s.you}
        </h2>
        <div className={styles.field}>
          <Input
            label={s.nameLabel}
            description={s.nameDetail}
            placeholder={s.namePlaceholder}
            value={settings.name}
            onChange={event => dispatch({ type: "updateSettings", settings: { name: event.target.value } })}
          />
        </div>
      </section>

      <section className={page.section} aria-labelledby="reset">
        <div className={page.header}>
          <h2 id="reset" className={page.sectionTitle}>
            {s.reset}
          </h2>
          <p className={page.sectionHint}>
            {s.resetDetail}
          </p>
        </div>
        <div>
          <ConfirmButton
            label={s.resetButton}
            prompt={s.resetPrompt}
            confirmLabel={s.resetButton}
            doneLabel={s.done}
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
