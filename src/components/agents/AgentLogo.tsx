import type { CSSProperties } from "react";
import type { AgentInfo } from "@/data/agents";
import styles from "./AgentLogo.module.css";

/**
 * O logo do agente num ladrilho claro (os logos de uma cor só são pretos e somem no tema escuro). `live` acende o
 * brilho na cor da marca: o agente está conectado ou trabalhando. Sem `size`, o tamanho vem do `--size` herdado (44px
 * se ninguém definir), para o CSS de quem usa poder mudá-lo por largura de tela. O logo do programa (Antigravity por trás
 * do Gemini) vai pequeno no canto; abaixo de 32px ele vira um borrão e fica de fora.
 */
export function AgentLogo({ agent, size, live = false, busy = false }: { agent: AgentInfo; size?: number; live?: boolean; busy?: boolean }) {
  const style = { "--tint": agent.tint, ...(size !== undefined && { "--size": `${size}px` }) } as CSSProperties;
  return (
    <span className={styles.logo} data-live={live} data-busy={busy} style={style} aria-hidden="true">
      <img src={agent.logo} alt="" draggable={false} />
      {agent.programLogo && (size === undefined || size >= 32) && (
        <span className={styles.program}>
          <img src={agent.programLogo} alt="" draggable={false} />
        </span>
      )}
    </span>
  );
}
