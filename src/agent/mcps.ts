import type { Mcp } from "@/data/types";
import { texts } from "@/i18n";
import { mcpRunning, mcpStart, mcpStop, type McpSpec, type McpStart } from "./bridge";

const t = texts({
  en: { removedWhileStarting: (name: string) => `${name} was removed while it was starting.` },
  "pt-BR": { removedWhileStarting: (name: string) => `O ${name} foi removido enquanto iniciava.` },
  es: { removedWhileStarting: (name: string) => `${name} se quitó mientras se iniciaba.` },
});

/** O spec que vai para o Rust, tanto para a IA local (`mcp_start`) quanto para os agentes instalados (`agent_run`). */
export function mcpSpec(mcp: Mcp): McpSpec {
  const r = mcp.runtime;
  return r.kind === "builtin" ? { id: mcp.id, builtin: r.group, args: r.args } : { id: mcp.id, package: r.package, node: r.node, args: r.args, env: r.env };
}

/**
 * O processo de cada MCP de verdade nesta sessão do app, como máquina de estados. "Instalado" é outra coisa: é a
 * lista salva em `installedMcps`, que sobrevive ao app fechar. Aqui é só o que está rodando agora.
 *
 *   stopped --startMcp--> starting --ok--> running        starting --erro--> stopped
 *   running --o processo morreu (syncMcps)--> stopped      starting|running --stopMcp--> stopped
 *
 * Quem não está no mapa está "stopped". Um MCP que morreu volta a "stopped", então o próximo `startMcp` o inicia
 * de novo em vez de achar que ele continua de pé.
 */
type Session = { status: "starting"; start: Promise<McpStart> } | { status: "running"; info: McpStart };

const sessions = new Map<string, Session>();

/** O que o MCP anunciou no handshake, se ele está rodando. */
export function mcpInfo(id: string): McpStart | undefined {
  const session = sessions.get(id);
  return session?.status === "running" ? session.info : undefined;
}

/** Inicia o MCP, ou devolve o que já está rodando. Pedidos simultâneos para o mesmo MCP dividem uma partida só. */
export function startMcp(mcp: Mcp): Promise<McpStart> {
  const current = sessions.get(mcp.id);
  if (current?.status === "running") return Promise.resolve(current.info);
  if (current?.status === "starting") return current.start;
  const session: Session = {
    status: "starting",
    start: mcpStart(mcpSpec(mcp)).then(
      info => {
        // Removido enquanto iniciava: o processo que acabou de subir não pode ficar rodando sem dono.
        if (sessions.get(mcp.id) !== session) {
          mcpStop(mcp.id).catch(() => undefined);
          throw new Error(t().removedWhileStarting(mcp.name));
        }
        sessions.set(mcp.id, { status: "running", info });
        return info;
      },
      error => {
        if (sessions.get(mcp.id) === session) sessions.delete(mcp.id);
        throw error;
      },
    ),
  };
  sessions.set(mcp.id, session);
  return session.start;
}

export async function stopMcp(id: string): Promise<void> {
  sessions.delete(id);
  await mcpStop(id).catch(() => undefined);
}

/** Para todos, inclusive os que o Rust ainda tem de uma sessão anterior da tela (recarregada sem fechar o app). */
export async function stopAllMcps(): Promise<void> {
  const ids = new Set(sessions.keys());
  for (const id of await mcpRunning().catch(() => [])) ids.add(id);
  await Promise.all([...ids].map(stopMcp));
}

/** Confere com o Rust quais processos continuam vivos e esquece os que morreram. */
export async function syncMcps(): Promise<void> {
  const alive = new Set(await mcpRunning());
  for (const [id, session] of sessions) {
    if (session.status === "running" && !alive.has(id)) sessions.delete(id);
  }
}
