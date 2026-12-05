import { openLink } from "@/agent/bridge";
import { ArrowLeft, BadgeCheck, Ban, Check, Server } from "lucide-react";
import { ActionIcon } from "@/components/ActionIcon";
import { ConfirmButton } from "@/components/ConfirmButton";
import { TitleWithInfo } from "@/components/InfoTip";
import { PromptBlock } from "@/components/PromptBlock";
import { TechDetails } from "@/components/TechDetails";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { actionById, categoryById, mcpById, needsNode } from "@/data/catalog";
import { buildPrompt, installLine } from "@/data/prompt";
import type { Mcp } from "@/data/types";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./ActionDetail.module.css";

export function ActionDetail({ id }: { id: string }) {
  const installed = useStoreSelector(s => s.installed);
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const dispatch = useDispatch();
  const { runAction } = useCommands();
  const action = actionById.get(id);

  if (!action) {
    return (
      <EmptyState
        title="Ação não encontrada"
        description="Ela pode ter sido removida da loja."
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
            Voltar à loja
          </Button>
        }
      />
    );
  }

  const entry = installed[action.id];
  const servers = action.mcps.map(m => mcpById.get(m)).filter((m): m is Mcp => Boolean(m));
  const unverified = servers.filter(m => !m.verified);
  // Mudar sem confirmação vale para todas; some quando a própria ação já promete algo mais forte (não muda nada).
  const never = action.never.some(item => /^(Mudar|Apagar|Criar)/.test(item)) ? action.never : ["Mudar ou apagar algo sem a sua confirmação", ...action.never];

  return (
    <div className={page.stack}>
      <div className={styles.top}>
        <a className={page.back} href={href({ name: "marketplace", tab: "acoes" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Loja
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
              <span>{categoryById.get(action.category)?.name}</span>
            </p>
          </div>
          <div className={styles.cta}>
            {entry ? (
              <>
                <Button onClick={() => runAction(action.id)} disabled={!entry.enabled}>
                  Começar
                </Button>
                <ConfirmButton
                  label="Remover"
                  prompt="Remover das suas ações?"
                  confirmLabel="Remover"
                  doneLabel="Removida"
                  onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                />
              </>
            ) : (
              <Button onClick={() => dispatch({ type: "install", ids: [action.id] })}>Adicionar</Button>
            )}
          </div>
        </header>
        {entry && !entry.enabled && <p className={page.sectionHint}>Esta ação está desativada. Ative em Minhas ações para usar.</p>}
      </div>

      <p className={styles.description}>{action.description}</p>

      {needsNode(action) && (
        <Alert tone="info" title="Precisa do Node.js">
          Algumas ferramentas desta ação rodam com o Node.js, um programa gratuito. Se ele não estiver no seu computador, a conversa avisa e diz
          qual versão instalar.{" "}
          <Button variant="ghost" size="sm" onClick={() => openLink("https://nodejs.org/pt-br/download")}>
            Baixar o Node.js
          </Button>
        </Alert>
      )}

      {unverified.length > 0 && (
        <Alert tone="warning" title="Esta ação usa ferramentas da comunidade">
          A IA vai usar {unverified.map(m => m.name).join(" e ")}, que o Doable não revisou. Confira os detalhes técnicos abaixo antes de começar.
        </Alert>
      )}

      <div className={styles.permissions}>
        <section className={page.section} aria-labelledby="can">
          <h2 id="can" className={page.sectionTitle}>
            O que esta ação pode fazer
          </h2>
          <ul className={styles.access}>
            {action.can.map(item => (
              <li key={item}>
                <Check size={16} strokeWidth={1.75} className={styles.check} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className={page.section} aria-labelledby="never">
          <h2 id="never" className={page.sectionTitle}>
            O que ela nunca faz
          </h2>
          <ul className={styles.access}>
            {never.map(item => (
              <li key={item}>
                <Ban size={16} strokeWidth={1.75} className={styles.never} aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={page.section} aria-labelledby="tools">
        <TitleWithInfo
          id="tools"
          className={page.sectionTitle}
          title="Ferramentas que ela usa"
          info="Esta ação conecta só estas ferramentas, e cada uma é preparada no primeiro uso."
        />
        <div className={page.group}>
          {servers.map(mcp => {
            const ready = installedMcps.includes(mcp.id);
            return (
              <div key={mcp.id} className={page.row}>
                <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                <div className={page.rowMain}>
                  <span className={page.rowTitle}>
                    {mcp.name} <span className={styles.by}>por {mcp.publisher}</span>
                  </span>
                  <span className={page.rowDetail}>{mcp.description}</span>
                  <TechDetails>
                    <code>{installLine(mcp)}</code>
                  </TechDetails>
                </div>
                <div className={page.rowActions}>
                  {mcp.verified ? (
                    <Badge tone="info" size="sm" icon={<BadgeCheck size={12} strokeWidth={2} />}>
                      Verificada
                    </Badge>
                  ) : (
                    <Badge tone="warning" size="sm" dot>
                      Comunidade
                    </Badge>
                  )}
                  <Badge tone={ready ? "success" : "neutral"} size="sm">
                    {ready ? "Pronta" : "Prepara no 1º uso"}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <TechDetails label="Ver as instruções que a IA recebe">
        <PromptBlock text={buildPrompt(action)} maxLines={14} />
      </TechDetails>
    </div>
  );
}
