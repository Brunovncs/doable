import { useEffect, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Download, ExternalLink, LogIn, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Progress } from "@/components/arc/progress/progress";
import { Select } from "@/components/arc/select/select";
import { TextShimmer } from "@/components/arc/text-shimmer/text-shimmer";
import { openLink, type AgentStatus, type InstallEvent } from "@/agent/bridge";
import { useAgentScan, useAgentStatus, type InstallState, type SignInState } from "@/agent/useAgents";
import { agentById, agents, suggestedModel, type AgentId, type AgentInfo } from "@/data/agents";
import { useDispatch, useStoreSelector } from "@/state/context";
import { CopyButton } from "../CopyButton";
import { TechDetails } from "../TechDetails";
import { AgentLogo } from "./AgentLogo";
import styles from "./AgentSetup.module.css";

/** Outro jeito de rodar as ações (IA local, OpenRouter, chave de API), mostrado em "Mais opções" por quem usa. */
export interface OtherOption {
  id: string;
  name: string;
  summary: string;
  icon: ReactNode;
}

const featured = agents.filter(a => a.featured);
const more = agents.filter(a => !a.featured);

const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Como num grupo de rádios nativo: Tab entra e sai do grupo de uma vez (só o cartão marcado é parada), e as setas,
 * Home e End movem o foco e já escolhem.
 */
function radioKeys(event: KeyboardEvent<HTMLDivElement>) {
  const radios = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const step = steps[event.key];
  const next = event.key === "Home" ? 0 : event.key === "End" ? radios.length - 1 : step ? (at + step + radios.length) % radios.length : -1;
  if (next < 0) return;
  event.preventDefault();
  radios[next]!.focus();
  radios[next]!.click();
}

/**
 * Escolher e conectar a IA que vai rodar as ações. A pergunta é pela conta que a pessoa já tem (ChatGPT, Gemini,
 * Claude); o programa que roda por trás aparece pequeno, como "via Codex". Embaixo, os passos da escolhida.
 * `others` e `renderOther` põem outros jeitos de rodar em "Mais opções" (a tela de configuração usa; as opções têm
 * o próprio seletor).
 */
export function AgentSetup({ onDone, others = [], renderOther }: { onDone?: () => void; others?: OtherOption[]; renderOther?: (id: string) => ReactNode }) {
  const connection = useStoreSelector(s => s.connection);
  const [selected, setSelected] = useState<string>(connection.external.agent);
  // "Não tenho nenhuma": o Gemini, com a explicação do plano grátis no painel.
  const [free, setFree] = useState(false);
  const [showMore, setShowMore] = useState(() => more.some(a => a.id === selected));
  const { found, error } = useAgentScan();
  const agent = agentById.get(selected as AgentId);

  const pick = (id: string) => {
    setSelected(id);
    setFree(false);
    // Quem chega a um de "Mais opções" por um link (o "sem conta nenhuma") vê o cartão marcado.
    if (!featured.some(a => a.id === id)) setShowMore(true);
  };
  // A parada do Tab de cada grupo: o cartão marcado, ou o primeiro se a escolha está no outro grupo.
  const moreIds = [...more.map(a => a.id), ...others.map(o => o.id)];
  const tabStop = (ids: string[], id: string) => (ids.includes(selected) ? selected === id : ids[0] === id);
  const card = (a: AgentInfo, index: number, big = false) => (
    <AgentCard
      key={a.id}
      agent={a}
      index={index}
      big={big}
      tabStop={tabStop(big ? featured.map(f => f.id) : moreIds, a.id)}
      selected={selected === a.id}
      installed={found?.get(a.id)?.path != null}
      onSelect={pick}
    />
  );

  return (
    <div className={styles.setup}>
      <h2 className={styles.question}>Qual IA você já usa?</h2>
      <div className={styles.featured} role="radiogroup" aria-label="Qual IA você já usa?" onKeyDown={radioKeys}>
        {featured.map((a, i) => card(a, i, true))}
      </div>

      <div className={styles.alt}>
        <Button
          variant="secondary"
          size="sm"
          aria-pressed={free}
          onClick={() => {
            setSelected("antigravity");
            setFree(true);
          }}
        >
          Não tenho nenhuma
        </Button>
        <button type="button" className={styles.moreToggle} aria-expanded={showMore} onClick={() => setShowMore(v => !v)}>
          Mais opções
          <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={showMore} aria-hidden="true" />
        </button>
      </div>

      {showMore && (
        <div className={styles.more} role="radiogroup" aria-label="Mais opções" onKeyDown={radioKeys}>
          {more.map((a, i) => card(a, i))}
          {others.map((o, i) => (
            <OptionCard key={o.id} index={more.length + i} tabStop={tabStop(moreIds, o.id)} selected={selected === o.id} name={o.name} detail={o.summary} logo={<span className={styles.otherIcon}>{o.icon}</span>} onSelect={() => pick(o.id)} />
          ))}
        </div>
      )}

      {error && (
        <Alert tone="danger" title="Não consegui conferir o que já está no computador">
          {error}
        </Alert>
      )}
      {agent ? <AgentConnect key={agent.id} agent={agent} free={free} onDone={onDone} /> : renderOther?.(selected)}
    </div>
  );
}

function OptionCard({
  index,
  big = false,
  tabStop,
  selected,
  name,
  detail,
  via,
  logo,
  tint,
  badge,
  onSelect,
}: {
  index: number;
  big?: boolean;
  tabStop: boolean;
  selected: boolean;
  name: string;
  detail: string;
  via?: string;
  logo: ReactNode;
  tint?: string;
  badge?: string;
  onSelect: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabStop ? 0 : -1}
      className={styles.card}
      data-big={big}
      data-selected={selected}
      style={tint ? ({ "--tint": tint } as CSSProperties) : undefined}
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
      onClick={onSelect}
    >
      {logo}
      <span className={styles.cardText}>
        <span className={styles.cardName}>{name}</span>
        <span className={styles.cardDetail}>{detail}</span>
        {via && <span className={styles.via}>via {via}</span>}
      </span>
      {badge && (
        <span className={styles.pill}>
          <span className={styles.dot} aria-hidden="true" />
          {badge}
        </span>
      )}
    </motion.button>
  );
}

function AgentCard({
  agent,
  index,
  big,
  tabStop,
  selected,
  installed,
  onSelect,
}: {
  agent: AgentInfo;
  index: number;
  big: boolean;
  tabStop: boolean;
  selected: boolean;
  installed: boolean;
  onSelect: (id: AgentId) => void;
}) {
  const connection = useStoreSelector(s => s.connection);
  const ext = connection.external;
  const inUse = connection.mode === "external" && ext.agent === agent.id && ext.connected;
  return (
    <OptionCard
      index={index}
      big={big}
      tabStop={tabStop}
      selected={selected}
      name={agent.name}
      detail={agent.plan}
      via={agent.program === agent.name ? undefined : agent.program}
      tint={agent.tint}
      badge={inUse ? "Em uso" : undefined}
      logo={<AgentLogo agent={agent} live={inUse || (selected && installed)} />}
      onSelect={() => onSelect(agent.id)}
    />
  );
}

type StepState = "done" | "current" | "todo";

function Step({ n, state, title, children }: { n: number; state: StepState; title: string; children?: ReactNode }) {
  return (
    <li className={styles.step} data-state={state}>
      <span className={styles.stepMark} aria-hidden="true">
        {state === "done" ? <Check size={14} strokeWidth={2.5} /> : n}
      </span>
      <div className={styles.stepBody}>
        <h4 className={styles.stepTitle}>{title}</h4>
        {children}
      </div>
    </li>
  );
}

function AgentConnect({ agent, free, onDone }: { agent: AgentInfo; free: boolean; onDone?: () => void }) {
  const connection = useStoreSelector(s => s.connection);
  const dispatch = useDispatch();
  const { status, checking, refresh, signIn, startSignIn, cancelSignIn, install, startInstall, cancelInstall, uninstall } = useAgentStatus(agent.id);
  const ext = connection.external;
  const installed = status?.installed ?? false;
  const signedIn = agent.signIn === null ? installed : status?.signedIn === true;
  const ready = installed && signedIn;
  const active = connection.mode === "external" && ext.agent === agent.id && ext.connected;
  const installing = install.phase === "running";
  const chosenModel = ext.models?.[agent.id];

  // A IA ativa saiu da conta (ou o programa foi removido) desde a última conferência: as conversas ficam barradas até
  // a pessoa entrar de novo. E quem entrou de novo volta a valer.
  useEffect(() => {
    if (!status || checking || ext.agent !== agent.id) return;
    if (status.signedIn === null && agent.signIn !== null) return;
    const account = status.account ?? null;
    const plan = status.plan ?? null;
    if (ext.connected !== ready || ext.account !== account || ext.plan !== plan) {
      dispatch({ type: "updateConnection", connection: { external: { ...ext, connected: ready, account, plan } } });
    }
  }, [status, checking, ready, agent.id, agent.signIn, ext, dispatch]);

  // Primeira vez com a lista de modelos: fica o sugerido. Um escolhido que a conta não oferece mais também troca.
  useEffect(() => {
    if (!status?.models.length) return;
    if (chosenModel && status.models.some(m => m.id === chosenModel)) return;
    const model = suggestedModel(agent, status.models, status.defaultModel);
    if (model) dispatch({ type: "setAgentModel", agent: agent.id, model });
  }, [status, chosenModel, agent, dispatch]);

  const use = () => {
    dispatch({ type: "activateMode", mode: "external", connection: { external: { ...ext, agent: agent.id, connected: true, account: status?.account ?? null, plan: status?.plan ?? null } } });
    onDone?.();
  };

  const step1: StepState = installed ? "done" : "current";
  const step2: StepState = !installed ? "todo" : signedIn ? "done" : "current";
  const step3: StepState = ready ? (active ? "done" : "current") : "todo";

  return (
    <section className={styles.panel} style={{ "--tint": agent.tint } as CSSProperties} aria-label={agent.name}>
      <header className={styles.panelHead}>
        <AgentLogo agent={agent} size={56} live={ready} busy={checking || signIn.phase === "waiting" || installing} />
        <div className={styles.panelText}>
          <h3 className={styles.panelTitle}>{agent.name}</h3>
          <p className={styles.panelPlan}>{agent.program === agent.name ? agent.plan : `${agent.plan} · via ${agent.program}`}</p>
        </div>
      </header>

      {free && (
        <Alert tone="info" title="Dá para começar de graça">
          Entre com a sua conta Google. O plano grátis tem um limite de uso por semana, e o Google pode usar as conversas para melhorar os produtos dele.
        </Alert>
      )}

      {agent.notice && status?.plan !== "api" && (
        <Alert tone="warning" title={agent.notice.title}>
          {agent.notice.text}
        </Alert>
      )}

      <ol className={styles.steps}>
        <Step n={1} state={step1} title={installed ? "Conexão preparada" : "Preparar a conexão"}>
          {installing ? (
            <InstallProgress agent={agent} install={install} onCancel={cancelInstall} />
          ) : !status && checking ? (
            <TextShimmer className={styles.muted}>Conferindo…</TextShimmer>
          ) : installed ? (
            <Installed agent={agent} version={status?.version ?? null} managed={status?.managed ?? false} install={install} onUpdate={() => void startInstall()} onRemove={() => void uninstall()} />
          ) : (
            <InstallChoice agent={agent} install={install} checking={checking} onInstall={() => void startInstall()} onRefresh={() => void refresh()} />
          )}
        </Step>

        <Step n={2} state={step2} title={signedIn ? "Conta conectada" : "Entrar"}>
          {installed && <SignIn agent={agent} status={status} signedIn={signedIn} checking={checking} signIn={signIn} onSignIn={api => void startSignIn(api)} onCancel={cancelSignIn} onRefresh={() => void refresh()} />}
        </Step>

        <Step n={3} state={step3} title="Usar">
          {ready && (
            <div className={styles.install}>
              {status && status.models.length > 0 && (
                <Select
                  className={styles.model}
                  label="Modelo"
                  placeholder="Escolha um modelo"
                  value={chosenModel ?? ""}
                  onValueChange={model => dispatch({ type: "setAgentModel", agent: agent.id, model })}
                  options={status.models.map(m => ({ value: m.id, label: m.name }))}
                />
              )}
              {active && onDone ? (
                <div className={styles.actions}>
                  <Button onClick={onDone}>Continuar</Button>
                </div>
              ) : active ? (
                <p className={styles.activeNote}>
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                  Em uso
                </p>
              ) : (
                <div className={styles.actions}>
                  <Button onClick={use}>Usar o {agent.name}</Button>
                </div>
              )}
            </div>
          )}
        </Step>
      </ol>

      <p className={styles.trust}>
        <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
        Cada ação conecta só as ferramentas de que precisa, e mudanças no seu computador esperam a sua confirmação.
      </p>
    </section>
  );
}

function SignIn({
  agent,
  status,
  signedIn,
  checking,
  signIn,
  onSignIn,
  onCancel,
  onRefresh,
}: {
  agent: AgentInfo;
  status: AgentStatus | null;
  signedIn: boolean;
  checking: boolean;
  signIn: SignInState;
  onSignIn: (api?: boolean) => void;
  onCancel: () => void;
  onRefresh: () => void;
}) {
  if (agent.signIn === null) {
    return (
      <>
        <p className={styles.muted}>O OpenCode usa a conta que você configurar nele: o plano pago dele ou a chave de um provedor. Os modelos grátis dele só valem dentro do próprio OpenCode.</p>
        <TechDetails>
          <p>
            Para configurar a conta: <code>opencode auth login</code>
          </p>
        </TechDetails>
      </>
    );
  }
  if (signedIn) {
    const line = [status?.account, status?.plan && planLabel(status.plan)].filter(Boolean).join(" · ");
    const canSwitch = agent.signIn.api && status?.plan !== "api";
    if (!line && !canSwitch) return null;
    return (
      <div className={styles.install}>
        {line && <p className={styles.muted}>{line}</p>}
        {canSwitch && (
          <div className={styles.actions}>
            <Button variant="ghost" size="sm" onClick={() => onSignIn(true)}>
              Trocar para uma conta da API
            </Button>
          </div>
        )}
      </div>
    );
  }
  if (signIn.phase === "waiting") {
    return (
      <div className={styles.install}>
        <TextShimmer className={styles.muted}>Termine o login no navegador…</TextShimmer>
        <div className={styles.actions}>
          {signIn.url && (
            <Button variant="secondary" size="sm" onClick={() => openLink(signIn.url!)}>
              <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
              Abrir de novo
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.install}>
      {status?.signedIn === null && status.detail && <p className={styles.muted}>{status.detail}</p>}
      {signIn.phase === "failed" && (
        <Alert tone="danger" title="O login não terminou">
          {signIn.error}
        </Alert>
      )}
      <div className={styles.actions}>
        <Button onClick={() => onSignIn()}>
          <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
          {agent.signIn.label}
        </Button>
        {agent.signIn.api && (
          <Button variant="secondary" onClick={() => onSignIn(true)}>
            {agent.signIn.api}
          </Button>
        )}
        <Button variant="ghost" size="sm" loading={checking} onClick={onRefresh}>
          <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
          Já entrei
        </Button>
      </div>
      <p className={styles.fine}>O login abre no navegador. O Doable não vê a sua senha.</p>
    </div>
  );
}

/** Ainda não preparado: o Doable baixa o programa oficial. Instalar por conta própria fica nos detalhes técnicos. */
function InstallChoice({ agent, install, checking, onInstall, onRefresh }: { agent: AgentInfo; install: InstallState; checking: boolean; onInstall: () => void; onRefresh: () => void }) {
  const failed = install.phase === "failed";
  return (
    <div className={styles.install}>
      {failed && (
        <Alert tone="danger" title="A preparação não terminou">
          {install.error}
        </Alert>
      )}
      <div className={styles.actions}>
        <Button onClick={onInstall}>
          <Download size={16} strokeWidth={1.75} aria-hidden="true" />
          {failed ? "Tentar de novo" : "Preparar"}
        </Button>
      </div>
      <p className={styles.fine}>
        Baixa o {agent.program}, o programa oficial {agent.by}{agent.signIn ? " para usar a sua conta" : ""}.
      </p>
      <TechDetails label="Instalar por conta própria">
        {agent.install.command && (
          <div className={styles.command}>
            <code>{agent.install.command}</code>
            <CopyButton value={agent.install.command} label="Copiar comando" iconOnly variant="ghost" />
          </div>
        )}
        <div className={styles.actions}>
          <Button variant="secondary" size="sm" onClick={() => openLink(agent.install.page)}>
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            Página de instalação
          </Button>
          <Button variant="ghost" size="sm" loading={checking} onClick={onRefresh}>
            <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            Já instalei
          </Button>
        </div>
      </TechDetails>
    </div>
  );
}

/** Quanto falta, sem megabytes nem fases: para a pessoa, é uma conexão sendo preparada. */
function installProgress(event: InstallEvent | null): number {
  switch (event?.phase) {
    case undefined:
    case "resolving":
      return 0;
    case "downloading":
      return event.total ? (event.received / event.total) * 90 : 45;
    case "verifying":
    case "extracting":
      return 95;
    case "checking":
      return 99;
  }
}

function InstallProgress({ agent, install, onCancel }: { agent: AgentInfo; install: InstallState; onCancel: () => void }) {
  const value = installProgress(install.phase === "running" ? install.event : null);
  return (
    <div className={styles.install}>
      <Progress className={styles.progress} value={value} label={`Preparando a conexão com o ${agent.name}…`} />
      <div className={styles.actions}>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

/** Já preparado. Versão, atualizar e remover a cópia do Doable ficam nos detalhes técnicos; a cópia da pessoa, o Doable não mexe. */
function Installed({ agent, version, managed, install, onUpdate, onRemove }: { agent: AgentInfo; version: string | null; managed: boolean; install: InstallState; onUpdate: () => void; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const line = [`${agent.program}${version ? ` ${version}` : ""}`, managed ? "instalado pelo Doable" : "instalado por você"].join(" · ");
  return (
    <div className={styles.install}>
      {install.phase === "failed" && (
        <Alert tone="danger" title="Não deu certo">
          {install.error}
        </Alert>
      )}
      <TechDetails>
        <p>{line}</p>
        {install.phase === "done" && !install.updated && <p className={styles.fine}>Já é a versão mais nova.</p>}
        {managed && (
          <div className={styles.actions}>
            <Button variant="ghost" size="sm" onClick={onUpdate}>
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
              Atualizar
            </Button>
            {confirming ? (
              <>
                <Button variant="danger" size="sm" onClick={onRemove}>
                  Remover o {agent.program}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                  Manter
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                Remover
              </Button>
            )}
          </div>
        )}
      </TechDetails>
    </div>
  );
}

function planLabel(plan: string): string {
  const names: Record<string, string> = { pro: "Claude Pro", max: "Claude Max", team: "Claude Team", enterprise: "Claude Enterprise", api: "Conta da API, cobrada por uso" };
  return names[plan] ?? plan;
}
