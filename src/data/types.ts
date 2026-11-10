export type CategoryId =
  | "computador"
  | "internet"
  | "arquivos"
  | "seguranca"
  | "financas"
  | "trabalho"
  | "casa"
  | "viagem"
  | "compras";

export interface Category {
  id: CategoryId;
  name: string;
}

/** Um servidor MCP que o agente instala quando uma ação precisa dele. Tudo aqui é simulado. */
export interface Mcp {
  id: string;
  name: string;
  publisher: string;
  verified: boolean;
  description: string;
  /** Como o agente instala: comando local ou URL de servidor remoto. */
  install: { kind: "npx" | "uvx" | "remoto"; target: string };
  tools: string[];
  /**
   * MCP público que o Doable roda de verdade no app desktop, com `npx -y <package>`.
   * Argumentos e variáveis aceitam {data}, {home}, {downloads}, {documents} e {desktop}.
   */
  runtime?: {
    package: string;
    /** Versão principal mínima do Node.js, a que o pacote declara em `engines` na versão fixada. Abaixo dela o Doable não roda o MCP. */
    node: number;
    args?: string[];
    env?: Record<string, string>;
    /** As únicas ferramentas entregues ao modelo. Sem isto, todas as que o MCP anunciar. */
    offer?: string[];
  };
  /** Ferramentas que só leem, para MCPs que não informam `readOnlyHint`. As outras pedem confirmação. */
  readOnly?: string[];
  /** O que aparece na conversa enquanto cada ferramenta roda, no lugar do nome técnico dela. */
  labels?: Record<string, string>;
}

export type Tone = "success" | "warning" | "danger" | "neutral";

export interface SimResultItem {
  label: string;
  value: string;
  tone?: Tone;
}

/**
 * Um bloco visual na conversa, no lugar de mais uma linha de "usei a ferramenta tal": medidores, a divisão do
 * disco, uma lista curta ou um veredito. Vem do roteiro simulado ou é montado do resultado de uma ferramenta real.
 */
export type Visual =
  | { type: "meters"; title: string; items: { label: string; percent: number; caption: string; tone?: Tone }[] }
  | { type: "breakdown"; title: string; caption?: string; unit: string; segments: { label: string; value: number; tone?: Tone | "accent" | "free" }[] }
  | { type: "list"; title: string; caption?: string; items: { label: string; meta?: string; badge?: string; tone?: Tone }[] }
  | { type: "verdict"; tone: Tone; title: string; detail: string }
  /** Colunas para contagens no tempo (telas azuis por mês) ou comparações curtas. */
  | { type: "bars"; title: string; caption?: string; items: { label: string; value: number; display?: string; tone?: Tone }[] }
  /** Previsão por dia: máxima e mínima, chance de chuva e o tempo em uma palavra. */
  | { type: "forecast"; title: string; caption?: string; days: { label: string; max: number; min: number; rain?: number; rainMm?: number; sky: Sky }[] };

export type Sky = "sun" | "partly" | "cloud" | "fog" | "drizzle" | "rain" | "storm" | "snow";

/**
 * Algo que a ação precisa pedir à pessoa no meio da execução. `secret` é uma senha: fica só na memória da tela,
 * nunca vai para o estado nem para o modelo, e é conferida no Have I Been Pwned por k-anonimato (só os 5 primeiros
 * caracteres do SHA-1 saem do computador). `message` é um texto para escrever ou colar: uma mensagem suspeita, um
 * link, uma pergunta.
 */
export interface InputField {
  kind: "secret" | "message";
  title: string;
  detail: string;
  label: string;
  placeholder?: string;
  submitLabel: string;
  note: string;
}

/** Roteiro da execução simulada de uma ação. */
export interface ActionSim {
  /**
   * Pedido feito antes das ferramentas. Uma senha (`secret`) troca o resto do roteiro pelo resultado da consulta.
   * Um texto (`message`) também é pedido pela IA local antes de o modelo começar, e entra no prompt como dado.
   */
  input?: InputField;
  tools: { name: string; label: string }[];
  /** Blocos mostrados depois das ferramentas, antes da explicação. */
  visuals?: Visual[];
  explanation: string;
  approval?: { title: string; detail: string; items?: { label: string; meta?: string }[]; doneText: string; deniedText: string };
  result: { title: string; items: SimResultItem[] };
}

export interface Action {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: CategoryId;
  icon: string;
  publisher: string;
  verified: boolean;
  installs: number;
  rating: number;
  isNew?: boolean;
  mcps: string[];
  /** Passos específicos que o prompt pede ao agente, além da instalação e das regras de segurança. */
  steps: string[];
  /** O que o usuário precisa saber antes de rodar, em linguagem simples. */
  access: string[];
  tags: string[];
  sim: ActionSim;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  author: string;
  actionIds: string[];
  installs: number;
}
