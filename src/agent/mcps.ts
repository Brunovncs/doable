import type { Mcp } from "@/data/types";
import { mcpRunning, mcpStart, mcpStop, type McpStart } from "./bridge";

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
  if (!mcp.runtime) return Promise.reject(new Error(`O ${mcp.name} ainda não tem uma versão de verdade.`));

  const { package: pkg, node, args, env } = mcp.runtime;
  const session: Session = {
    status: "starting",
    start: mcpStart({ id: mcp.id, package: pkg, node, args, env }).then(
      info => {
        // Removido enquanto iniciava: o processo que acabou de subir não pode ficar rodando sem dono.
        if (sessions.get(mcp.id) !== session) {
          mcpStop(mcp.id).catch(() => undefined);
          throw new Error(`O ${mcp.name} foi removido enquanto iniciava.`);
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
