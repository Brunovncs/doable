import { useEffect, useState } from "react";
import { Check, ExternalLink, KeyRound, LogIn } from "lucide-react";
import { cloudKeyDelete, cloudKeySave, cloudModels, errorText, isCancelled, openLink, openRouterCredits, openRouterSignIn, openRouterSignInCancel, type CloudModelInfo } from "@/agent/bridge";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { PasswordField } from "@/components/arc/password-field/password-field";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { byokProviders, type ByokProvider, type CloudProvider, type ExecMode } from "@/data/connections";
import { formatUsd } from "@/lib/format";
import { texts } from "@/i18n";
import { useDispatch, useStoreSelector } from "@/state/context";
import { monthSpend } from "@/state/metering";
import type { CloudModel } from "@/state/types";
import { TitleWithInfo } from "./InfoTip";
import { AgentSetup } from "./agents/AgentSetup";
import { LocalSetup } from "./local/LocalSetup";
import styles from "./ModeSetup.module.css";
import { friendlyError } from "@/agent/errors";

const t = texts({
  en: {
    openRouterTitle: "My OpenRouter account",
    openRouterInfo: "You sign in with your own account, and each conversation is paid from your OpenRouter credits. The key stays in Windows Credential Manager.",
    connected: (last4: string | null | undefined) => `Connected${last4 ? `, key ending in ${last4}` : ""}.`,
    capLabel: "Monthly spending cap in OpenDoo",
    capDetail: "OpenDoo adds up the cost OpenRouter reports on each answer and stops running when it reaches the cap.",
    noCap: "No cap",
    useOpenRouter: "Use OpenRouter",
    disconnect: "Disconnect",
    continueInBrowser: "Continue in your browser and authorize OpenDoo…",
    openAgain: "Open again",
    cancel: "Cancel",
    signInFailed: "Couldn't sign in",
    signIn: "Sign in with OpenRouter",
    spentMonth: (usd: string) => `${usd} spent by OpenDoo this month`,
    accountCredit: (usd: string) => `${usd} of credit in the account`,
    keyRemaining: (usd: string) => `${usd} left in this key's limit`,
    byokTitle: "My API key",
    byokInfo: "Billing goes straight to your account with the provider. The key stays in Windows Credential Manager, never in OpenDoo.",
    byokSaved: (provider: string, last4: string) => `${provider} API, key ending in ${last4}.`,
    useMyKey: "Use my key",
    removeKey: "Remove key",
    provider: "Provider",
    apiKey: "API key",
    showKey: "Show key",
    hideKey: "Hide key",
    keyRejected: "Key not accepted",
    checkAndSave: "Check and save",
    perMillion: (input: string, output: string) => ` · ${input} / ${output} per million tokens`,
    loadingModels: "Looking up the models…",
    modelsFailed: "Couldn't list the models",
    searchModel: "Search models",
    searchPlaceholder: "E.g. claude, gpt, gemini, qwen",
    model: "Model",
    chooseModel: "Choose a model",
    modelDetail: "Only models that use tools show up, since actions need them.",
  },
  "pt-BR": {
    openRouterTitle: "Minha conta OpenRouter",
    openRouterInfo: "Você entra com a sua conta, e cada conversa sai dos seus créditos no OpenRouter. A chave fica no cofre de senhas do Windows.",
    connected: (last4: string | null | undefined) => `Conectada${last4 ? `, chave terminada em ${last4}` : ""}.`,
    capLabel: "Teto de gasto por mês no OpenDoo",
    capDetail: "O OpenDoo soma o custo que o OpenRouter informa em cada resposta e para de rodar quando chegar no teto.",
    noCap: "Sem teto",
    useOpenRouter: "Usar o OpenRouter",
    disconnect: "Desconectar",
    continueInBrowser: "Continue no navegador e autorize o OpenDoo…",
    openAgain: "Abrir de novo",
    cancel: "Cancelar",
    signInFailed: "Não deu para entrar",
    signIn: "Entrar com o OpenRouter",
    spentMonth: (usd: string) => `${usd} gastos pelo OpenDoo este mês`,
    accountCredit: (usd: string) => `${usd} de crédito na conta`,
    keyRemaining: (usd: string) => `${usd} restantes no limite desta chave`,
    byokTitle: "Minha chave de API",
    byokInfo: "A cobrança vai direto para a sua conta no provedor. A chave fica no cofre de senhas do Windows, nunca no OpenDoo.",
    byokSaved: (provider: string, last4: string) => `API ${provider}, chave terminada em ${last4}.`,
    useMyKey: "Usar minha chave",
    removeKey: "Remover chave",
    provider: "Provedor",
    apiKey: "Chave de API",
    showKey: "Mostrar chave",
    hideKey: "Esconder chave",
    keyRejected: "Chave não aceita",
    checkAndSave: "Conferir e salvar",
    perMillion: (input: string, output: string) => ` · ${input} / ${output} por milhão de tokens`,
    loadingModels: "Buscando os modelos…",
    modelsFailed: "Não deu para listar os modelos",
    searchModel: "Buscar modelo",
    searchPlaceholder: "Ex.: claude, gpt, gemini, qwen",
    model: "Modelo",
    chooseModel: "Escolha um modelo",
    modelDetail: "Só aparecem os que usam ferramentas, que as ações precisam.",
  },
  es: {
    openRouterTitle: "Mi cuenta de OpenRouter",
    openRouterInfo: "Entras con tu propia cuenta, y cada conversación se paga con tus créditos de OpenRouter. La clave queda en el Administrador de credenciales de Windows.",
    connected: (last4: string | null | undefined) => `Conectada${last4 ? `, clave terminada en ${last4}` : ""}.`,
    capLabel: "Tope de gasto mensual en OpenDoo",
    capDetail: "OpenDoo suma el costo que OpenRouter informa en cada respuesta y deja de ejecutar cuando llega al tope.",
    noCap: "Sin tope",
    useOpenRouter: "Usar OpenRouter",
    disconnect: "Desconectar",
    continueInBrowser: "Continúa en el navegador y autoriza a OpenDoo…",
    openAgain: "Abrir de nuevo",
    cancel: "Cancelar",
    signInFailed: "No se pudo entrar",
    signIn: "Entrar con OpenRouter",
    spentMonth: (usd: string) => `${usd} gastados por OpenDoo este mes`,
    accountCredit: (usd: string) => `${usd} de crédito en la cuenta`,
    keyRemaining: (usd: string) => `${usd} restantes en el límite de esta clave`,
    byokTitle: "Mi clave de API",
    byokInfo: "El cobro va directo a tu cuenta con el proveedor. La clave queda en el Administrador de credenciales de Windows, nunca en OpenDoo.",
    byokSaved: (provider: string, last4: string) => `API de ${provider}, clave terminada en ${last4}.`,
    useMyKey: "Usar mi clave",
    removeKey: "Quitar clave",
    provider: "Proveedor",
    apiKey: "Clave de API",
    showKey: "Mostrar clave",
    hideKey: "Ocultar clave",
    keyRejected: "Clave no aceptada",
    checkAndSave: "Verificar y guardar",
    perMillion: (input: string, output: string) => ` · ${input} / ${output} por millón de tokens`,
    loadingModels: "Buscando los modelos…",
    modelsFailed: "No se pudieron listar los modelos",
    searchModel: "Buscar modelo",
    searchPlaceholder: "Ej.: claude, gpt, gemini, qwen",
    model: "Modelo",
    chooseModel: "Elige un modelo",
    modelDetail: "Solo aparecen los que usan herramientas, que las acciones necesitan.",
  },
});

/** Passo de configuração de um modo de execução. Chama `onDone` quando o modo fica ativo. */
export function ModeSetup({ mode, onDone }: { mode: ExecMode; onDone?: () => void }) {
  switch (mode) {
    case "local":
      return <LocalSetup onDone={onDone} />;
    case "openrouter":
      return <OpenRouterSetup onDone={onDone} />;
    case "byok":
      return <ByokSetup onDone={onDone} />;
    case "external":
      return <AgentSetup onDone={onDone} />;
  }
}

function useActivate(mode: ExecMode, onDone?: () => void) {
  const connection = useStoreSelector(s => s.connection);
  const dispatch = useDispatch();
  const active = connection.mode === mode;
  const activate = () => {
    dispatch({ type: "activateMode", mode });
    onDone?.();
  };
  return { active, activate };
}

function Header({ title, info }: { title: string; info: string }) {
  return <TitleWithInfo as="h3" className={styles.title} title={title} info={info} />;
}

function ActiveNote({ children }: { children: string }) {
  return (
    <p className={styles.active}>
      <Check size={16} strokeWidth={2} aria-hidden="true" />
      {children}
    </p>
  );
}

type Login = { phase: "idle" } | { phase: "waiting"; url?: string } | { phase: "failed"; error: string };

const caps = [null, 1, 2, 5, 10, 20, 50];

function OpenRouterSetup({ onDone }: { onDone?: () => void }) {
  const connection = useStoreSelector(s => s.connection);
  const dispatch = useDispatch();
  const { active, activate } = useActivate("openrouter", onDone);
  const account = connection.openrouter;
  const [login, setLogin] = useState<Login>({ phase: "idle" });
  const patch = (change: Partial<typeof account>) => dispatch({ type: "updateConnection", connection: { openrouter: { ...account, ...change } } });

  const signIn = async () => {
    setLogin({ phase: "waiting" });
    try {
      const { last4 } = await openRouterSignIn(event => {
        if (event.type === "url") setLogin({ phase: "waiting", url: event.url });
      });
      patch({ connected: true, last4 });
      setLogin({ phase: "idle" });
    } catch (error) {
      const text = errorText(error);
      setLogin(isCancelled(text) ? { phase: "idle" } : { phase: "failed", error: friendlyError(text) });
    }
  };

  const s = t();

  const disconnect = () => {
    void cloudKeyDelete("openrouter").catch(() => undefined);
    dispatch({ type: "disconnectMode", mode: "openrouter" });
  };

  return (
    <div className={styles.panel}>
      <Header title={s.openRouterTitle} info={s.openRouterInfo} />
      {account.connected ? (
        <>
          <ActiveNote>{s.connected(account.last4)}</ActiveNote>
          <Credits spent={monthSpend(connection)} />
          <div className={styles.field}>
            <CloudModelPicker provider="openrouter" value={account.model} onChange={model => patch({ model })} />
          </div>
          <div className={styles.field}>
            <Select
              label={s.capLabel}
              description={s.capDetail}
              options={caps.map(cap => ({ value: String(cap), label: cap === null ? s.noCap : formatUsd(cap) }))}
              value={String(account.monthlyCap)}
              onValueChange={v => patch({ monthlyCap: v === "null" ? null : Number(v) })}
            />
          </div>
          <div className={styles.actions}>
            {!active && (
              <Button disabled={!account.model} onClick={activate}>
                {s.useOpenRouter}
              </Button>
            )}
            <Button variant="ghost" onClick={disconnect}>
              {s.disconnect}
            </Button>
          </div>
        </>
      ) : login.phase === "waiting" ? (
        <div className={styles.form}>
          <TextShimmer>{s.continueInBrowser}</TextShimmer>
          <div className={styles.actions}>
            {login.url && (
              <Button variant="secondary" onClick={() => openLink(login.url!)}>
                <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
                {s.openAgain}
              </Button>
            )}
            <Button variant="ghost" onClick={() => void openRouterSignInCancel().catch(() => undefined)}>
              {s.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.form}>
          {login.phase === "failed" && (
            <Alert tone="danger" title={s.signInFailed}>
              {login.error}
            </Alert>
          )}
          <div className={styles.actions}>
            <Button onClick={() => void signIn()}>
              <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
              {s.signIn}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Os créditos da conta, perguntados ao OpenRouter ao abrir a tela, e o gasto do mês somado pelo OpenDoo. */
function Credits({ spent }: { spent: number }) {
  const [credits, setCredits] = useState<Awaited<ReturnType<typeof openRouterCredits>> | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    openRouterCredits().then(
      c => live && setCredits(c),
      () => live && setCredits("failed"),
    );
    return () => {
      live = false;
    };
  }, []);
  const s = t();
  const parts = [s.spentMonth(formatUsd(spent))];
  if (credits && credits !== "failed") {
    if (credits.scope === "account" && credits.remaining !== null) parts.push(s.accountCredit(formatUsd(credits.remaining)));
    else if (credits.remaining !== null) parts.push(s.keyRemaining(formatUsd(credits.remaining)));
  }
  return <p className={styles.note}>{parts.join(" · ")}</p>;
}

function ByokSetup({ onDone }: { onDone?: () => void }) {
  const connection = useStoreSelector(s => s.connection);
  const dispatch = useDispatch();
  const { active, activate } = useActivate("byok", onDone);
  const saved = connection.byok;
  const [provider, setProvider] = useState<ByokProvider>(saved?.provider ?? "anthropic");
  const [key, setKey] = useState("");
  // Ou a pessoa está digitando (talvez com a chave recusada), ou a chave está sendo conferida com o provedor.
  const [form, setForm] = useState<{ status: "editing"; error?: string } | { status: "checking" }>({ status: "editing" });
  const expected = byokProviders.find(p => p.value === provider)!;
  const error = form.status === "editing" ? form.error : undefined;

  async function save() {
    if (form.status === "checking") return;
    const trimmed = key.trim();
    if (!trimmed) return;
    setForm({ status: "checking" });
    try {
      const { last4 } = await cloudKeySave(provider, trimmed);
      dispatch({ type: "updateConnection", connection: { byok: { provider, last4, model: null } } });
      setKey("");
      setForm({ status: "editing" });
    } catch (reason) {
      setForm({ status: "editing", error: friendlyError(reason) });
    }
  }

  const s = t();

  const remove = () => {
    if (saved) void cloudKeyDelete(saved.provider).catch(() => undefined);
    dispatch({ type: "disconnectMode", mode: "byok" });
  };

  return (
    <div className={styles.panel}>
      <Header title={s.byokTitle} info={s.byokInfo} />
      {saved ? (
        <>
          <ActiveNote>{s.byokSaved(byokProviders.find(p => p.value === saved.provider)?.label ?? saved.provider, saved.last4)}</ActiveNote>
          <div className={styles.field}>
            <CloudModelPicker
              provider={saved.provider}
              value={saved.model}
              onChange={model => dispatch({ type: "updateConnection", connection: { byok: { ...saved, model } } })}
            />
          </div>
          <div className={styles.actions}>
            {!active && (
              <Button disabled={!saved.model} onClick={activate}>
                {s.useMyKey}
              </Button>
            )}
            <Button variant="ghost" onClick={remove}>
              {s.removeKey}
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.form}>
          <Select label={s.provider} options={byokProviders.map(p => ({ value: p.value, label: p.label }))} value={provider} onValueChange={v => setProvider(v as ByokProvider)} />
          <PasswordField
            label={s.apiKey}
            placeholder={`${expected.prefix}...`}
            value={key}
            autoComplete="off"
            messages={{ showPassword: s.showKey, hidePassword: s.hideKey }}
            disabled={form.status === "checking"}
            onChange={event => {
              setKey(event.target.value);
              setForm({ status: "editing" });
            }}
          />
          {error && (
            <Alert tone="danger" title={s.keyRejected}>
              {error}
            </Alert>
          )}
          <div className={styles.actions}>
            <Button loading={form.status === "checking"} disabled={!key.trim()} onClick={() => void save()}>
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              {s.checkAndSave}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Modelos que costumam ir bem nas ações (ferramentas, português, preço), mostrados primeiro quando existem. */
const preferred = [/claude-sonnet/i, /gpt-5(\.\d+)?-mini/i, /gemini-[\d.]+-flash(?!-lite)/i, /claude-haiku/i, /gpt-5(\.\d+)?$/i, /gemini-[\d.]+-pro/i, /qwen3/i, /deepseek/i];
const rank = (m: CloudModelInfo) => {
  const i = preferred.findIndex(re => re.test(m.id));
  return i < 0 ? preferred.length : i;
};

type ModelList = { status: "loading" } | { status: "ok"; models: CloudModelInfo[] } | { status: "failed"; error: string };

const price = (m: { priceIn?: number | null; priceOut?: number | null }) =>
  m.priceIn != null && m.priceOut != null ? t().perMillion(formatUsd(m.priceIn), formatUsd(m.priceOut)) : "";

/**
 * O modelo da nuvem. Só entram os que aceitam ferramentas: sem elas as ações não funcionam. A lista do OpenRouter
 * tem centenas, então há uma busca; sem busca aparecem primeiro os que costumam ir bem.
 */
function CloudModelPicker({ provider, value, onChange }: { provider: CloudProvider; value: CloudModel | null; onChange: (model: CloudModel) => void }) {
  const [list, setList] = useState<ModelList>({ status: "loading" });
  const [query, setQuery] = useState("");

  useEffect(() => {
    let live = true;
    cloudModels(provider).then(
      models => live && setList({ status: "ok", models: models.filter(m => m.tools).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) }),
      error => live && setList({ status: "failed", error: friendlyError(error) }),
    );
    return () => {
      live = false;
    };
  }, [provider]);

  const s = t();
  if (list.status === "loading") return <TextShimmer className={styles.note}>{s.loadingModels}</TextShimmer>;
  if (list.status === "failed") return <Alert tone="danger" title={s.modelsFailed}>{list.error}</Alert>;

  const q = query.trim().toLowerCase();
  const matches = (q ? list.models.filter(m => `${m.name} ${m.id}`.toLowerCase().includes(q)) : list.models).slice(0, 60);
  const options: { id: string; name: string; priceIn?: number | null; priceOut?: number | null }[] = value && !matches.some(m => m.id === value.id) ? [{ id: value.id, name: value.name }, ...matches] : matches;
  return (
    <div className={styles.form}>
      {list.models.length > 12 && <SearchField label={s.searchModel} placeholder={s.searchPlaceholder} value={query} onValueChange={setQuery} />}
      <Select
        label={s.model}
        placeholder={s.chooseModel}
        description={s.modelDetail}
        options={options.map(m => ({ value: m.id, label: `${m.name}${price(m)}` }))}
        value={value?.id}
        onValueChange={id => {
          const found = list.models.find(m => m.id === id);
          if (found) onChange({ id: found.id, name: found.name });
        }}
      />
    </div>
  );
}
