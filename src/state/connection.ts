import { desktop } from "@/agent/bridge";
import type { ExecMode } from "@/data/connections";
import type { Connection, LocalConfig } from "./types";

/**
 * A única definição de "este jeito de rodar está pronto". O reducer usa para ativar um modo, o gate para deixar
 * uma execução começar e as telas para mostrar o estado.
 */
export function isReady(c: Connection, mode: ExecMode): boolean {
  switch (mode) {
    case "doable":
      return true;
    case "chatgpt":
      return c.chatgpt.connected;
    case "openrouter":
      return c.openrouter.connected;
    case "byok":
      return c.byok !== null;
    case "external":
      return c.external.detected;
    case "local":
      // No desktop o runner procura o programa a cada execução e explica se não achar; no navegador vale a simulação.
      return Boolean(c.local.model) && (desktop || c.local.detected);
  }
}

/**
 * O estado do modo ativo. "needsSetup" existe de propósito: trocar de agente externo ou de programa de IA local
 * deixa o modo ativo enquanto a pessoa termina de configurar, e as execuções ficam barradas até lá. Já desconectar
 * uma conta volta para o agente do Doable (`disconnectMode` no reducer).
 */
export type ModeStatus = "none" | "ready" | "needsSetup";

export function modeStatus(c: Connection): ModeStatus {
  if (!c.mode) return "none";
  return isReady(c, c.mode) ? "ready" : "needsSetup";
}

/**
 * Aplica uma mudança na configuração da IA local mantendo o que depende dela: outro programa ou endereço esquece
 * o modelo escolhido, e o teste de ferramentas só vale para o modelo em que foi feito.
 */
export function patchLocal(local: LocalConfig, change: Partial<LocalConfig>): LocalConfig {
  const next = { ...local, ...change };
  if (next.runtime !== local.runtime || next.baseUrl !== local.baseUrl) {
    next.detected = change.detected ?? false;
    next.model = change.model ?? null;
    next.modelName = change.modelName ?? null;
  }
  if (next.toolCheck && next.toolCheck.model !== next.model) next.toolCheck = null;
  return next;
}
