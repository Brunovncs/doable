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

/** Os grupos de ferramentas que o próprio OpenDoo serve como MCP (`opendoo --mcp <grupo>`, em src-tauri). */
export type BuiltinGroup = "pc" | "net" | "files" | "docs" | "printers" | "link" | "calendar";

/**
 * Como o OpenDoo roda o MCP no app desktop. `npm`: um pacote público com `npx -y <package>`, numa versão fixada.
 * `builtin`: um grupo de ferramentas do próprio OpenDoo, sem baixar nada. Argumentos e variáveis aceitam {data},
 * {home}, {downloads}, {documents} e {desktop}.
 */
export type McpRuntime =
  | {
      kind: "npm";
      package: string;
      /** Versão principal mínima do Node.js, a que o pacote declara em `engines` na versão fixada. Abaixo dela o OpenDoo não roda o MCP. */
      node: number;
      args?: string[];
      env?: Record<string, string>;
      /** As únicas ferramentas entregues ao modelo. Sem isto, todas as que o MCP anunciar. */
      offer?: string[];
    }
  | { kind: "builtin"; group: BuiltinGroup; args?: string[]; offer?: string[] };

/** Um servidor MCP que uma ação usa. Todos rodam de verdade no app desktop. */
export interface Mcp {
  id: string;
  name: string;
  publisher: string;
  verified: boolean;
  description: string;
  tools: string[];
  runtime: McpRuntime;
  /** Ferramentas que só leem, para MCPs que não informam `readOnlyHint`. As outras pedem confirmação. */
  readOnly?: string[];
  /** O que aparece na conversa enquanto cada ferramenta roda, no lugar do nome técnico dela. */
  labels?: Record<string, string>;
}

export type Tone = "success" | "warning" | "danger" | "neutral";

/**
 * Um bloco visual na conversa, no lugar de mais uma linha de "usei a ferramenta tal": medidores, a divisão do
 * disco, uma lista curta ou um veredito. Montado do resultado de uma ferramenta.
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

export interface Action {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: CategoryId;
  icon: string;
  publisher: string;
  verified: boolean;
  mcps: string[];
  /** Passos específicos que o prompt pede ao agente, além da instalação e das regras de segurança. */
  steps: string[];
  /** O que a ação pode ver e fazer, em linguagem simples, como as permissões de um app de celular. */
  can: string[];
  /**
   * O que ela nunca faz, além de mudar algo sem confirmação (que vale para todas e a tela já mostra). Só o que o
   * OpenDoo garante: a pasta do MCP, o modo só leitura, o que é enviado.
   */
  never: string[];
  tags: string[];
  /**
   * Pedido feito antes de a IA começar. Um texto (`message`: um link, uma mensagem suspeita, um caminho) entra no
   * prompt como dado. Uma senha (`secret`) é pedida pela ferramenta password_check e nunca chega à IA.
   */
  input?: InputField;
}

export interface Collection {
  id: string;
  name: string;
  description: string;
  actionIds: string[];
}
