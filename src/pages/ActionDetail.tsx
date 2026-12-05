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
import { lang, texts, type Lang } from "@/i18n";
import { href, navigate } from "@/lib/router";
import { useCommands } from "@/state/commands";
import { useDispatch, useStoreSelector } from "@/state/context";
import page from "./page.module.css";
import styles from "./ActionDetail.module.css";

const t = texts({
  en: {
    notFound: "Action not found",
    notFoundDetail: "It may have been removed from the store.",
    backToStore: "Back to the store",
    neverWithout: "Change or delete anything without your OK",
    store: "Store",
    verified: "Verified",
    start: "Start",
    remove: "Remove",
    removePrompt: "Remove from your actions?",
    removed: "Removed",
    add: "Add",
    disabledHint: "This action is turned off. Turn it on in My actions to use it.",
    needsNode: "Needs Node.js",
    needsNodeDetail: "Some tools in this action run on Node.js, a free program. If it's not on your computer, the conversation will tell you and say which version to install.",
    nodeUrl: "https://nodejs.org/en/download",
    downloadNode: "Download Node.js",
    community: "This action uses community tools",
    communityDetail: (names: string) => `The AI will use ${names}, which OpenDoo hasn't reviewed. Check the technical details below before you start.`,
    and: " and ",
    can: "What this action can do",
    never: "What it never does",
    tools: "Tools it uses",
    toolsInfo: "This action connects only these tools, and each one is set up the first time it's used.",
    by: (publisher: string) => `by ${publisher}`,
    verifiedTool: "Verified",
    communityTool: "Community",
    ready: "Ready",
    firstUse: "Sets up on first use",
    prompt: "See the instructions the AI gets",
  },
  "pt-BR": {
    notFound: "Ação não encontrada",
    notFoundDetail: "Ela pode ter sido removida da loja.",
    backToStore: "Voltar à loja",
    neverWithout: "Mudar ou apagar algo sem a sua confirmação",
    store: "Loja",
    verified: "Verificado",
    start: "Começar",
    remove: "Remover",
    removePrompt: "Remover das suas ações?",
    removed: "Removida",
    add: "Adicionar",
    disabledHint: "Esta ação está desativada. Ative em Minhas ações para usar.",
    needsNode: "Precisa do Node.js",
    needsNodeDetail: "Algumas ferramentas desta ação rodam com o Node.js, um programa gratuito. Se ele não estiver no seu computador, a conversa avisa e diz qual versão instalar.",
    nodeUrl: "https://nodejs.org/pt-br/download",
    downloadNode: "Baixar o Node.js",
    community: "Esta ação usa ferramentas da comunidade",
    communityDetail: (names: string) => `A IA vai usar ${names}, que o OpenDoo não revisou. Confira os detalhes técnicos abaixo antes de começar.`,
    and: " e ",
    can: "O que esta ação pode fazer",
    never: "O que ela nunca faz",
    tools: "Ferramentas que ela usa",
    toolsInfo: "Esta ação conecta só estas ferramentas, e cada uma é preparada no primeiro uso.",
    by: (publisher: string) => `por ${publisher}`,
    verifiedTool: "Verificada",
    communityTool: "Comunidade",
    ready: "Pronta",
    firstUse: "Prepara no 1º uso",
    prompt: "Ver as instruções que a IA recebe",
  },
  es: {
    notFound: "No se encontró la acción",
    notFoundDetail: "Puede que la hayan quitado de la tienda.",
    backToStore: "Volver a la tienda",
    neverWithout: "Cambiar o borrar algo sin tu confirmación",
    store: "Tienda",
    verified: "Verificado",
    start: "Empezar",
    remove: "Quitar",
    removePrompt: "¿Quitar de tus acciones?",
    removed: "Quitada",
    add: "Agregar",
    disabledHint: "Esta acción está desactivada. Actívala en Mis acciones para usarla.",
    needsNode: "Necesita Node.js",
    needsNodeDetail: "Algunas herramientas de esta acción funcionan con Node.js, un programa gratuito. Si no está en tu computadora, la conversación te avisa y te dice qué versión instalar.",
    nodeUrl: "https://nodejs.org/es/download",
    downloadNode: "Descargar Node.js",
    community: "Esta acción usa herramientas de la comunidad",
    communityDetail: (names: string) => `La IA va a usar ${names}, que OpenDoo no revisó. Revisa los detalles técnicos abajo antes de empezar.`,
    and: " y ",
    can: "Lo que esta acción puede hacer",
    never: "Lo que nunca hace",
    tools: "Herramientas que usa",
    toolsInfo: "Esta acción conecta solo estas herramientas, y cada una se prepara la primera vez que se usa.",
    by: (publisher: string) => `de ${publisher}`,
    verifiedTool: "Verificada",
    communityTool: "Comunidad",
    ready: "Lista",
    firstUse: "Se prepara al primer uso",
    prompt: "Ver las instrucciones que recibe la IA",
  },
});

/** Um "nunca" da própria ação que já promete não mudar nada, em cada idioma do catálogo. */
const strongNever: Record<Lang, RegExp> = {
  en: /^(Change|Delete|Create|Modify)/,
  "pt-BR": /^(Mudar|Apagar|Criar)/,
  es: /^(Cambiar|Borrar|Eliminar|Crear|Modificar)/,
};

export function ActionDetail({ id }: { id: string }) {
  const installed = useStoreSelector(s => s.installed);
  const installedMcps = useStoreSelector(s => s.installedMcps);
  const dispatch = useDispatch();
  const { runAction } = useCommands();
  const action = actionById.get(id);
  const s = t();

  if (!action) {
    return (
      <EmptyState
        title={s.notFound}
        description={s.notFoundDetail}
        action={
          <Button variant="secondary" onClick={() => navigate({ name: "marketplace", tab: "acoes" })}>
            {s.backToStore}
          </Button>
        }
      />
    );
  }

  const entry = installed[action.id];
  const servers = action.mcps.map(m => mcpById.get(m)).filter((m): m is Mcp => Boolean(m));
  const unverified = servers.filter(m => !m.verified);
  // Mudar sem confirmação vale para todas; some quando a própria ação já promete algo mais forte (não muda nada).
  const never = action.never.some(item => strongNever[lang()].test(item)) ? action.never : [s.neverWithout, ...action.never];

  return (
    <div className={page.stack}>
      <div className={styles.top}>
        <a className={page.back} href={href({ name: "marketplace", tab: "acoes" })}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          {s.store}
        </a>
        <header className={styles.header}>
          <ActionIcon name={action.icon} size={24} className={styles.icon} />
          <div className={styles.headText}>
            <h1 className={page.title}>{action.name}</h1>
            <p className={styles.meta}>
              <span className={styles.publisher}>
                {action.publisher}
                {action.verified && <BadgeCheck size={15} strokeWidth={1.75} className={styles.verified} aria-label={s.verified} />}
              </span>
              <span aria-hidden="true">·</span>
              <span>{categoryById.get(action.category)?.name}</span>
            </p>
          </div>
          <div className={styles.cta}>
            {entry ? (
              <>
                <Button onClick={() => runAction(action.id)} disabled={!entry.enabled}>
                  {s.start}
                </Button>
                <ConfirmButton
                  label={s.remove}
                  prompt={s.removePrompt}
                  confirmLabel={s.remove}
                  doneLabel={s.removed}
                  onConfirm={() => dispatch({ type: "uninstall", id: action.id })}
                />
              </>
            ) : (
              <Button onClick={() => dispatch({ type: "install", ids: [action.id] })}>{s.add}</Button>
            )}
          </div>
        </header>
        {entry && !entry.enabled && <p className={page.sectionHint}>{s.disabledHint}</p>}
      </div>

      <p className={styles.description}>{action.description}</p>

      {needsNode(action) && (
        <Alert tone="info" title={s.needsNode}>
          {s.needsNodeDetail}{" "}
          <Button variant="ghost" size="sm" onClick={() => openLink(s.nodeUrl)}>
            {s.downloadNode}
          </Button>
        </Alert>
      )}

      {unverified.length > 0 && (
        <Alert tone="warning" title={s.community}>
          {s.communityDetail(unverified.map(m => m.name).join(s.and))}
        </Alert>
      )}

      <div className={styles.permissions}>
        <section className={page.section} aria-labelledby="can">
          <h2 id="can" className={page.sectionTitle}>
            {s.can}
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
            {s.never}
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
          title={s.tools}
          info={s.toolsInfo}
        />
        <div className={page.group}>
          {servers.map(mcp => {
            const ready = installedMcps.includes(mcp.id);
            return (
              <div key={mcp.id} className={page.row}>
                <Server size={20} strokeWidth={1.75} className={page.rowIcon} aria-hidden="true" />
                <div className={page.rowMain}>
                  <span className={page.rowTitle}>
                    {mcp.name} <span className={styles.by}>{s.by(mcp.publisher)}</span>
                  </span>
                  <span className={page.rowDetail}>{mcp.description}</span>
                  <TechDetails>
                    <code>{installLine(mcp)}</code>
                  </TechDetails>
                </div>
                <div className={page.rowActions}>
                  {mcp.verified ? (
                    <Badge tone="info" size="sm" icon={<BadgeCheck size={12} strokeWidth={2} />}>
                      {s.verifiedTool}
                    </Badge>
                  ) : (
                    <Badge tone="warning" size="sm" dot>
                      {s.communityTool}
                    </Badge>
                  )}
                  <Badge tone={ready ? "success" : "neutral"} size="sm">
                    {ready ? s.ready : s.firstUse}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <TechDetails label={s.prompt}>
        <PromptBlock text={buildPrompt(action)} maxLines={14} />
      </TechDetails>
    </div>
  );
}
