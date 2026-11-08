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
  runtime?: { package: string; args?: string[]; env?: Record<string, string> };
  /** Ferramentas que só leem, para MCPs que não informam `readOnlyHint`. As outras pedem confirmação. */
  readOnly?: string[];
}

export interface SimResultItem {
  label: string;
  value: string;
  tone?: "success" | "warning" | "danger" | "neutral";
}

/** Roteiro da execução simulada de uma ação. */
export interface ActionSim {
  tools: { name: string; label: string }[];
  explanation: string;
  approval?: { title: string; detail: string; doneText: string; deniedText: string };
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
