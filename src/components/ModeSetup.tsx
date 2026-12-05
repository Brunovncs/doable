import { useEffect, useState } from "react";
import { Check, ExternalLink, KeyRound, LogIn } from "lucide-react";
import { cloudKeyDelete, cloudKeySave, cloudModels, errorText, openLink, openRouterCredits, openRouterSignIn, openRouterSignInCancel, type CloudModelInfo } from "@/agent/bridge";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { PasswordField } from "@/components/arc/password-field/password-field";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Select } from "@/components/arc/select/select";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { byokProviders, type ByokProvider, type CloudProvider, type ExecMode } from "@/data/connections";
import { formatUsd } from "@/lib/format";
import { useDispatch, useStoreSelector } from "@/state/context";
import { monthSpend } from "@/state/metering";
import type { CloudModel } from "@/state/types";
import { TitleWithInfo } from "./InfoTip";
import { AgentSetup } from "./agents/AgentSetup";
import { LocalSetup } from "./local/LocalSetup";
import styles from "./ModeSetup.module.css";
import { friendlyError } from "@/agent/errors";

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
      setLogin(text === "cancelado" ? { phase: "idle" } : { phase: "failed", error: friendlyError(text) });
    }
  };

  const disconnect = () => {
    void cloudKeyDelete("openrouter").catch(() => undefined);
    dispatch({ type: "disconnectMode", mode: "openrouter" });
  };

  return (
    <div className={styles.panel}>
      <Header title="Minha conta OpenRouter" info="Você entra com a sua conta, e cada conversa sai dos seus créditos no OpenRouter. A chave fica no cofre de senhas do Windows." />
      {account.connected ? (
        <>
          <ActiveNote>{`Conectada${account.last4 ? `, chave terminada em ${account.last4}` : ""}.`}</ActiveNote>
          <Credits spent={monthSpend(connection)} />
          <div className={styles.field}>
            <CloudModelPicker provider="openrouter" value={account.model} onChange={model => patch({ model })} />
          </div>
          <div className={styles.field}>
            <Select
              label="Teto de gasto por mês no Doable"
              description="O Doable soma o custo que o OpenRouter informa em cada resposta e para de rodar quando chegar no teto."
              options={caps.map(cap => ({ value: String(cap), label: cap === null ? "Sem teto" : formatUsd(cap) }))}
              value={String(account.monthlyCap)}
              onValueChange={v => patch({ monthlyCap: v === "null" ? null : Number(v) })}
            />
          </div>
          <div className={styles.actions}>
            {!active && (
              <Button disabled={!account.model} onClick={activate}>
                Usar o OpenRouter
              </Button>
            )}
            <Button variant="ghost" onClick={disconnect}>
              Desconectar
            </Button>
          </div>
        </>
      ) : login.phase === "waiting" ? (
        <div className={styles.form}>
          <TextShimmer>Continue no navegador e autorize o Doable…</TextShimmer>
          <div className={styles.actions}>
            {login.url && (
              <Button variant="secondary" onClick={() => openLink(login.url!)}>
                <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
                Abrir de novo
              </Button>
            )}
            <Button variant="ghost" onClick={() => void openRouterSignInCancel().catch(() => undefined)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.form}>
          {login.phase === "failed" && (
            <Alert tone="danger" title="Não deu para entrar">
              {login.error}
            </Alert>
          )}
          <div className={styles.actions}>
            <Button onClick={() => void signIn()}>
              <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
              Entrar com o OpenRouter
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Os créditos da conta, perguntados ao OpenRouter ao abrir a tela, e o gasto do mês somado pelo Doable. */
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
  const parts = [`${formatUsd(spent)} gastos pelo Doable este mês`];
  if (credits && credits !== "failed") {
    if (credits.scope === "account" && credits.remaining !== null) parts.push(`${formatUsd(credits.remaining)} de crédito na conta`);
    else if (credits.remaining !== null) parts.push(`${formatUsd(credits.remaining)} restantes no limite desta chave`);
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

  const remove = () => {
    if (saved) void cloudKeyDelete(saved.provider).catch(() => undefined);
    dispatch({ type: "disconnectMode", mode: "byok" });
  };

  return (
    <div className={styles.panel}>
      <Header title="Minha chave de API" info="A cobrança vai direto para a sua conta no provedor. A chave fica no cofre de senhas do Windows, nunca no Doable." />
      {saved ? (
        <>
          <ActiveNote>{`API ${byokProviders.find(p => p.value === saved.provider)?.label}, chave terminada em ${saved.last4}.`}</ActiveNote>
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
                Usar minha chave
              </Button>
            )}
            <Button variant="ghost" onClick={remove}>
              Remover chave
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.form}>
          <Select label="Provedor" options={byokProviders.map(p => ({ value: p.value, label: p.label }))} value={provider} onValueChange={v => setProvider(v as ByokProvider)} />
          <PasswordField
            label="Chave de API"
            placeholder={`${expected.prefix}...`}
            value={key}
            autoComplete="off"
            messages={{ showPassword: "Mostrar chave", hidePassword: "Esconder chave" }}
            disabled={form.status === "checking"}
            onChange={event => {
              setKey(event.target.value);
              setForm({ status: "editing" });
            }}
          />
          {error && (
            <Alert tone="danger" title="Chave não aceita">
              {error}
            </Alert>
          )}
          <div className={styles.actions}>
            <Button loading={form.status === "checking"} disabled={!key.trim()} onClick={() => void save()}>
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              Conferir e salvar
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
  m.priceIn != null && m.priceOut != null ? ` · ${formatUsd(m.priceIn)} / ${formatUsd(m.priceOut)} por milhão de tokens` : "";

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

  if (list.status === "loading") return <TextShimmer className={styles.note}>Buscando os modelos…</TextShimmer>;
  if (list.status === "failed") return <Alert tone="danger" title="Não deu para listar os modelos">{list.error}</Alert>;

  const q = query.trim().toLowerCase();
  const matches = (q ? list.models.filter(m => `${m.name} ${m.id}`.toLowerCase().includes(q)) : list.models).slice(0, 60);
  const options: { id: string; name: string; priceIn?: number | null; priceOut?: number | null }[] = value && !matches.some(m => m.id === value.id) ? [{ id: value.id, name: value.name }, ...matches] : matches;
  return (
    <div className={styles.form}>
      {list.models.length > 12 && <SearchField label="Buscar modelo" placeholder="Ex.: claude, gpt, gemini, qwen" value={query} onValueChange={setQuery} />}
      <Select
        label="Modelo"
        placeholder="Escolha um modelo"
        description="Só aparecem os que usam ferramentas, que as ações precisam."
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
