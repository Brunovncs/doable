import { useState } from "react";
import { Check, KeyRound, LogIn, Search, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { PasswordField } from "@/components/arc/password-field/password-field";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { Select } from "@/components/arc/select/select";
import { Slider } from "@/components/arc/slider/slider";
import {
  byokProviders,
  externalAgents,
  externalById,
  planById,
  type ByokProvider,
  type ExecMode,
  type ExternalAgentId,
} from "@/data/connections";
import { formatUsd } from "@/lib/format";
import { useDelay, useFakeAsync } from "@/lib/useFakeAsync";
import { useStore } from "@/state/context";
import { InfoTip, TitleWithInfo } from "./InfoTip";
import { PlanCards } from "./PlanCards";
import { LocalSetup } from "./local/LocalSetup";
import styles from "./ModeSetup.module.css";

/** Passo de configuração de um modo de execução. Chama `onDone` quando o modo fica ativo. */
export function ModeSetup({ mode, onDone }: { mode: ExecMode; onDone?: () => void }) {
  switch (mode) {
    case "doable":
      return <DoableSetup onDone={onDone} />;
    case "chatgpt":
      return <ChatgptSetup onDone={onDone} />;
    case "local":
      return <LocalSetup onDone={onDone} />;
    case "openrouter":
      return <OpenRouterSetup onDone={onDone} />;
    case "byok":
      return <ByokSetup onDone={onDone} />;
    case "external":
      return <ExternalSetup onDone={onDone} />;
  }
}

function useActivate(mode: ExecMode, onDone?: () => void) {
  const { state, dispatch } = useStore();
  const active = state.connection.mode === mode;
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

function DoableSetup({ onDone }: { onDone?: () => void }) {
  const { state } = useStore();
  const { active, activate } = useActivate("doable", onDone);
  const plan = planById.get(state.connection.plan);
  return (
    <div className={styles.panel}>
      <Header
        title="Agente do Doable"
        info="O Doable roda as ações com modelos de vários provedores e escolhe o mais barato que resolve. MCPs verificados são instalados sem perguntar; os da comunidade só com a sua permissão."
      />
      {active && <ActiveNote>{`Em uso, plano ${plan?.name}.`}</ActiveNote>}
      <PlanCards onSubscribed={activate} />
      {!active && state.connection.plan !== "free" && (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={activate}>
            Voltar a usar o plano {plan?.name}
          </Button>
        </div>
      )}
    </div>
  );
}

function ChatgptSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch } = useStore();
  const { active, activate } = useActivate("chatgpt", onDone);
  const chatgpt = state.connection.chatgpt;
  // O login simulado: fechado, na tela de consentimento ou conectando depois do "Permitir".
  const [login, setLogin] = useState<"closed" | "consent" | "connecting">("closed");
  const [cap, setCap] = useState(chatgpt.capPercent);
  const connecting = useDelay(900);

  const closeLogin = () => {
    connecting.cancel();
    setLogin("closed");
  };
  const allow = () => {
    setLogin("connecting");
    connecting.start(() => {
      dispatch({ type: "activateMode", mode: "chatgpt", connection: { chatgpt: { ...chatgpt, connected: true, capPercent: cap } } });
      setLogin("closed");
      onDone?.();
    });
  };

  return (
    <div className={styles.panel}>
      <Header
        title="Meu plano do ChatGPT"
        info="Com o login do ChatGPT, as ações contam no uso incluído do seu plano Plus ou Pro. O Doable não vê suas conversas nem memórias. Quando o limite acaba, as ações param e nada é cobrado à parte."
      />

      {chatgpt.connected ? (
        <>
          <ActiveNote>{`Conectado ao ChatGPT ${chatgpt.plan}.`}</ActiveNote>
          <div className={styles.field}>
            <Slider
              label="Limite semanal para o Doable"
              min={5}
              max={100}
              step={5}
              value={chatgpt.capPercent}
              format={v => `${v}% do plano`}
              onValueChange={v => dispatch({ type: "updateConnection", connection: { chatgpt: { ...chatgpt, capPercent: v } } })}
            />
          </div>
          <div className={styles.actions}>
            {!active && <Button onClick={activate}>Usar meu plano do ChatGPT</Button>}
            <Button variant="ghost" onClick={() => dispatch({ type: "disconnectMode", mode: "chatgpt" })}>
              Desconectar
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <Button onClick={() => setLogin("consent")}>
            <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
            Entrar com ChatGPT
          </Button>
        </div>
      )}

      <Dialog open={login !== "closed"} onOpenChange={open => !open && closeLogin()}>
        <DialogContent title="Usar seu plano do ChatGPT no Doable?" description="Simulação da tela de consentimento.">
          <div className={styles.consent}>
            <ul className={styles.list}>
              <li>
                <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                Plano encontrado: ChatGPT Plus
              </li>
              <li>
                <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                Sem acesso às suas conversas e memórias
              </li>
              <li>
                <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
                Nada é cobrado à parte
              </li>
            </ul>
            <Slider label="Limite semanal para o Doable" min={5} max={100} step={5} value={cap} format={v => `${v}% do plano`} onValueChange={setCap} />
            <div className={styles.actions}>
              <Button loading={login === "connecting"} onClick={() => login === "consent" && allow()}>
                Permitir
              </Button>
              <Button variant="secondary" onClick={closeLogin}>
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OpenRouterSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch } = useStore();
  const { active, activate } = useActivate("openrouter", onDone);
  const account = state.connection.openrouter;
  const connect = useFakeAsync();

  return (
    <div className={styles.panel}>
      <Header
        title="Minha conta OpenRouter"
        info="Você entra na sua conta OpenRouter e autoriza o Doable. Cada execução é cobrada nos seus créditos, pelo preço de tabela do modelo. O Doable não vê seu cartão nem sua senha."
      />
      {account.connected ? (
        <>
          <ActiveNote>{`Conectada. Saldo: ${formatUsd(account.balance)}.`}</ActiveNote>
          <div className={styles.field}>
            <Slider
              label="Teto de gasto por mês"
              min={1}
              max={20}
              step={1}
              value={account.monthlyCap}
              format={v => formatUsd(v)}
              onValueChange={v => dispatch({ type: "updateConnection", connection: { openrouter: { ...account, monthlyCap: v } } })}
            />
          </div>
          <div className={styles.actions}>
            {!active && <Button onClick={activate}>Usar minha conta OpenRouter</Button>}
            <Button
              variant="ghost"
              onClick={() => dispatch({ type: "disconnectMode", mode: "openrouter" })}
            >
              Desconectar
            </Button>
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <Button
            loading={connect.pending}
            onClick={() =>
              connect.run(() => {
                dispatch({ type: "activateMode", mode: "openrouter", connection: { openrouter: { ...account, connected: true } } });
                onDone?.();
              })
            }
          >
            <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
            Conectar conta OpenRouter
          </Button>
        </div>
      )}
    </div>
  );
}

function ByokSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch } = useStore();
  const { active, activate } = useActivate("byok", onDone);
  const saved = state.connection.byok;
  const [provider, setProvider] = useState<ByokProvider>(saved?.provider ?? "anthropic");
  const [key, setKey] = useState("");
  // Ou a pessoa está digitando (talvez com a chave recusada), ou a chave está sendo conferida.
  const [form, setForm] = useState<{ status: "editing"; error?: string } | { status: "checking" }>({ status: "editing" });
  const checking = useDelay(700);
  const expected = byokProviders.find(p => p.value === provider)!;
  const error = form.status === "editing" ? form.error : undefined;

  function save() {
    if (form.status === "checking") return;
    const trimmed = key.trim();
    if (!trimmed.startsWith(expected.prefix) || trimmed.length < 20) {
      setForm({ status: "editing", error: `Chaves da ${expected.label} começam com ${expected.prefix} e são mais longas.` });
      return;
    }
    setForm({ status: "checking" });
    checking.start(() => {
      dispatch({ type: "activateMode", mode: "byok", connection: { byok: { provider, last4: trimmed.slice(-4), spent: 0 } } });
      setKey("");
      setForm({ status: "editing" });
      onDone?.();
    });
  }

  return (
    <div className={styles.panel}>
      <Header
        title="Minha chave de API"
        info="A cobrança vai direto para a sua conta no provedor. Na versão real, a chave fica no cofre do Windows e nunca sai do seu computador. Nesta demonstração só os 4 últimos caracteres são guardados."
      />
      {saved ? (
        <>
          <ActiveNote>{`API ${byokProviders.find(p => p.value === saved.provider)?.label}, chave terminada em ${saved.last4}.`}</ActiveNote>
          <div className={styles.actions}>
            {!active && <Button onClick={activate}>Usar minha chave</Button>}
            <Button variant="ghost" onClick={() => dispatch({ type: "disconnectMode", mode: "byok" })}>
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
            <Alert tone="danger" title="Chave inválida">
              {error}
            </Alert>
          )}
          <div className={styles.actions}>
            <Button loading={form.status === "checking"} onClick={save}>
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
              Salvar chave
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ExternalSetup({ onDone }: { onDone?: () => void }) {
  const { state, dispatch } = useStore();
  const { active, activate } = useActivate("external", onDone);
  const external = state.connection.external;
  const agent = externalById.get(external.agent)!;
  const detect = useFakeAsync();

  return (
    <div className={styles.panel}>
      <Header title="Agente externo" info="O agente recebe o prompt de cada botão e instala os MCPs por conta própria. O uso conta na assinatura dele, não no Doable." />
      <RadioCards
        aria-label="Agente"
        layout="list"
        value={external.agent}
        onValueChange={v => {
          detect.cancel();
          dispatch({ type: "updateConnection", connection: { external: { agent: v as ExternalAgentId, detected: false } } });
        }}
        options={externalAgents.map(a => ({ value: a.id, label: a.name, description: a.requires }))}
      />
      {external.detected ? (
        <>
          <ActiveNote>{`${agent.name} encontrado (simulado).`}</ActiveNote>
          <div className={styles.actions}>
            {!active && <Button onClick={activate}>Usar o {agent.name}</Button>}
            <InfoTip label={`Como funciona com o ${agent.name}`}>{agent.how}</InfoTip>
          </div>
        </>
      ) : (
        <div className={styles.actions}>
          <Button
            variant="secondary"
            loading={detect.pending}
            onClick={() => detect.run(() => dispatch({ type: "updateConnection", connection: { external: { ...external, detected: true } } }))}
          >
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            Procurar no computador
          </Button>
          <InfoTip label={`Como funciona com o ${agent.name}`}>{agent.how}</InfoTip>
        </div>
      )}
    </div>
  );
}
