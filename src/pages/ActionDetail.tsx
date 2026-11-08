import { ArrowLeft, BadgeCheck, Check, Server, Star } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { TitleWithInfo } from "@/components/InfoTip";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { CodeBlock } from "@/components/arc/code-block/code-block";
import { ConfirmMorph } from "@/components/arc/confirm-morph/confirm-morph";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, categoryById, mcpById } from "@/data/catalog";
import { buildPrompt, installLine } from "@/data/prompt";
import type { Mcp } from "@/data/types";
import { formatInstalls, formatRating } from "@/lib/format";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useStore } from "@/state/context";
import page from "./page.module.css";
import styles from "./ActionDetail.module.css";

export function ActionDetail({ id }: { id: string }) {
  const { state, dispatch } = useStore();
  const { runAction } = useCommands();
  const action = actionById.get(id);

  if (!action) {
    return (
      <EmptyState
        title="Ação não encontrada"
        description="Ela pode ter sido removida do marketplace."
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
            Voltar ao marketplace
          </Button>
        }
      />
    );
  }

  const entry = state.installed[action.id];
  const servers = action.mcps.map(m => mcpById.get(m)).filter((m): m is Mcp => Boolean(m));
  const unverified = servers.filter(m => !m.verified);

  return (
    <div className={page.stack}>
      <div className={styles.top}>
        <a className={page.back} href={href({ name: "marketplace", tab: "acoes" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Marketplace
        </a>
        <header className={styles.header}>
          <ActionIcon name={action.icon} size={24} className={styles.icon} />
          <div className={styles.headText}>
            <h1 className={page.title}>{action.name}</h1>
            <p className={styles.meta}>
              <span className={styles.publisher}>
                {action.publisher}
                {action.verified && <BadgeCheck size={15} strokeWidth={1.75} className={styles.verified} aria-label="Verificado" />}
              </span>
              <span aria-hidden="true">·</span>
              <span className={styles.rating}>
                <Star size={14} strokeWidth={1.75} aria-hidden="true" />
                {formatRating(action.rating)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatInstalls(action.installs)}</span>
              <span aria-hidden="true">·</span>
              <span>{categoryById.get(action.category)?.name}</span>
            </p>
          </div>
          <div className={styles.cta}>
            {entry ? (
              <>
                <Button onClick={() => runAction(action.id)} disabled={!entry.enabled}>
                  Executar
                </Button>
                <ConfirmMorph
                  label="Desinstalar"
                  prompt="Desinstalar esta ação?"
                  confirmLabel="Desinstalar"
                  cancelLabel="Cancelar"
                  doneLabel="Desinstalada"
                  onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                />
              </>
            ) : (
              <Button onClick={() => dispatch({ type: "install", ids: [action.id] })}>Instalar</Button>
            )}
          </div>
        </header>
        {entry && !entry.enabled && <p className={page.sectionHint}>Esta ação está desativada. Ative em Minhas ações para executar.</p>}
      </div>

      <p className={styles.description}>{action.description}</p>

      {unverified.length > 0 && (
        <Alert tone="warning" title="Esta ação usa MCPs da comunidade">
          O agente vai instalar {unverified.map(m => m.name).join(" e ")}, que a Doable não revisou. Confira o comando de instalação abaixo antes de executar.
        </Alert>
      )}

      <section className={page.section} aria-labelledby="access">
        <TitleWithInfo
          id="access"
          className={page.sectionTitle}
          title="O que esta ação acessa"
          info="O agente pede sua confirmação antes de alterar, apagar ou enviar qualquer coisa."
        />
        <ul className={styles.access}>
          {action.access.map(item => (
            <li key={item}>
              <Check size={16} strokeWidth={1.75} className={styles.check} aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className={page.section} aria-labelledby="mcps">
        <h2 id="mcps" className={page.sectionTitle}>
          MCPs que o agente instala
        </h2>
        <div className={page.group}>
          {servers.map(mcp => {
            const installed = state.installedMcps.includes(mcp.id);
            return (
              <div key={mcp.id} className={page.row}>
                <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                <div className={page.rowMain}>
                  <span className={page.rowTitle}>
                    {mcp.name} <span className={styles.by}>por {mcp.publisher}</span>
                  </span>
                  <span className={page.rowDetail}>{mcp.description}</span>
                  <code className={styles.command}>{installLine(mcp)}</code>
                </div>
                <div className={page.rowActions}>
                  {mcp.verified ? (
                    <Badge tone="info" size="sm" icon={<BadgeCheck size={12} strokeWidth={2} />}>
                      Verificado
                    </Badge>
                  ) : (
                    <Badge tone="warning" size="sm" dot>
                      Comunidade
                    </Badge>
                  )}
                  <Badge tone={installed ? "success" : "neutral"} size="sm">
                    {installed ? "Já instalado" : "Instala na 1ª execução"}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={page.section} aria-labelledby="prompt">
        <TitleWithInfo id="prompt" className={page.sectionTitle} title="O prompt deste botão" info="Clicar no botão entrega exatamente este texto ao agente." />
        <CodeBlock code={buildPrompt(action)} filename={`${action.id}.md`} language="markdown" maxLines={14} />
      </section>
    </div>
  );
}
