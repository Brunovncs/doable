import antigravityLogo from "@/assets/agents/antigravity.svg";
import claudeLogo from "@/assets/agents/claude.svg";
import claudeCodeLogo from "@/assets/agents/claude-code.svg";
import codexLogo from "@/assets/agents/codex.svg";
import copilotLogo from "@/assets/agents/copilot.svg";
import cursorLogo from "@/assets/agents/cursor.svg";
import geminiLogo from "@/assets/agents/gemini.svg";
import openaiLogo from "@/assets/agents/openai.svg";
import opencodeLogo from "@/assets/agents/opencode.svg";

/**
 * Agentes de IA que a pessoa já tem (ou instala) no computador. O Doable roda o programa oficial com o login que a
 * própria pessoa fez nele e entrega a ação inteira; nunca pega o token da assinatura. Ver src-tauri/src/agents.rs.
 */
export type AgentId = "antigravity" | "claude-code" | "codex" | "copilot" | "opencode" | "cursor";

export interface AgentInfo {
  id: AgentId;
  /** O nome que a pessoa conhece: a IA da conta dela (ChatGPT, Gemini, Claude), não o programa que roda por trás. */
  name: string;
  /** O programa oficial que o Doable instala e roda com essa conta. Aparece como "via Codex", sem esconder nada. */
  program: string;
  /** Quem faz o programa, para a frase "o programa oficial da OpenAI". */
  by: string;
  /** Qual conta paga o uso. */
  plan: string;
  /** O logo de quem a pessoa reconhece: a marca da IA quando o Doable tem o arquivo dela, senão o do programa. */
  logo: string;
  /** O logo do programa, pequeno no canto do logo da marca, quando os dois são diferentes. */
  programLogo?: string;
  /** Cor da marca, para o brilho do logo. */
  tint: string;
  /**
   * O botão de login. `null`: a conta se configura no próprio agente (OpenCode). Os modelos grátis do OpenCode não
   * servem: valem só nos clientes dele, e apps de terceiros são recusados de propósito (anomalyco/opencode#49144).
   */
  signIn: { label: string; /** O login com uma conta da API, cobrada por uso, quando o programa oferece. */ api?: string } | null;
  /** Um aviso antes do login, quando usar a conta por outro app tem uma dúvida que a pessoa deve saber. */
  notice?: { title: string; text: string };
  /**
   * O modelo que o Doable sugere: o primeiro da lista do agente cujo id contém este trecho. Sem ele (ou sem
   * nenhum que combine), vale o padrão do próprio agente.
   */
  modelHint?: string;
  install: { page: string; command?: string };
  /**
   * De onde o Doable baixa o agente quando a pessoa clica em Instalar (src-tauri/src/agent_install.rs), e se a fonte
   * publica um hash para conferir o arquivo. A Cursor não publica: aí vale o HTTPS do domínio dela.
   */
  download: { from: string; checked: boolean };
  /**
   * Como o agente pede confirmação: `live` pergunta antes de cada comando (ACP); `after` é barrado pelo próprio
   * agente e a pessoa libera depois (Claude Code), ou só lê até a pessoa confirmar as mudanças (Codex).
   */
  approvals: "live" | "after";
  /** Aparece primeiro, nos cartões grandes. Os outros ficam em "Mais opções". */
  featured?: boolean;
}

export const agents: AgentInfo[] = [
  {
    id: "codex",
    name: "ChatGPT",
    program: "Codex",
    by: "da OpenAI",
    plan: "Conta do ChatGPT",
    logo: openaiLogo,
    programLogo: codexLogo,
    tint: "#7a5af8",
    signIn: { label: "Entrar com ChatGPT" },
    modelHint: "luna",
    install: { page: "https://learn.chatgpt.com/docs/codex/cli", command: "npm install -g @openai/codex" },
    download: { from: "do npm da OpenAI", checked: true },
    approvals: "after",
    featured: true,
  },
  {
    id: "antigravity",
    name: "Gemini",
    program: "Antigravity",
    by: "do Google",
    plan: "Conta Google, com plano grátis",
    logo: geminiLogo,
    programLogo: antigravityLogo,
    tint: "#4285f4",
    signIn: { label: "Entrar com Google" },
    modelHint: "hydrogen",
    install: { page: "https://antigravity.google/download" },
    download: { from: "do GitHub do Google", checked: true },
    approvals: "live",
    featured: true,
  },
  {
    id: "claude-code",
    name: "Claude",
    program: "Claude Code",
    by: "da Anthropic",
    plan: "Claude Pro, Max ou API",
    logo: claudeLogo,
    programLogo: claudeCodeLogo,
    tint: "#d97757",
    signIn: { label: "Entrar com Claude", api: "Usar uma conta da API" },
    // Ver D-014: a página legal do Claude Code permite, a do Agent SDK ainda pede aprovação, e a cobrança já mudou em 2026.
    notice: {
      title: "Sobre usar a assinatura do Claude",
      text: "A Anthropic deixa você entrar no Claude Code com a sua assinatura, mas não confirmou o uso por outros apps, e já mudou a cobrança desse uso em 2026. Com uma conta da API não há dúvida: você paga à Anthropic só o que usar.",
    },
    modelHint: "sonnet",
    install: { page: "https://code.claude.com/docs", command: "irm https://claude.ai/install.ps1 | iex" },
    download: { from: "do npm da Anthropic", checked: true },
    approvals: "after",
    featured: true,
  },
  {
    // "GitHub Copilot", e não só "Copilot": o Copilot que vem no Windows é outro produto, da Microsoft.
    id: "copilot",
    name: "GitHub Copilot",
    program: "Copilot CLI",
    by: "do GitHub",
    plan: "Conta GitHub",
    logo: copilotLogo,
    tint: "#8b5cf6",
    signIn: { label: "Entrar com GitHub" },
    install: { page: "https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli", command: "npm install -g @github/copilot" },
    download: { from: "do npm do GitHub", checked: true },
    approvals: "live",
    featured: true,
  },
  {
    id: "cursor",
    name: "Cursor",
    program: "Cursor CLI",
    by: "da Cursor",
    plan: "Conta Cursor",
    logo: cursorLogo,
    tint: "#0ea5e9",
    signIn: { label: "Entrar com Cursor" },
    install: { page: "https://cursor.com/cli" },
    download: { from: "do site da Cursor", checked: false },
    approvals: "live",
  },
  {
    id: "opencode",
    name: "OpenCode",
    program: "OpenCode",
    by: "do projeto OpenCode",
    plan: "Plano pago do OpenCode ou chave própria",
    logo: opencodeLogo,
    tint: "#64748b",
    signIn: null,
    install: { page: "https://opencode.ai/download", command: "npm install -g opencode-ai" },
    download: { from: "do npm do OpenCode", checked: true },
    approvals: "live",
  },
];

export const agentById = new Map(agents.map(a => [a.id, a]));

/** O modelo que o Doable sugere para o agente, dentre os que ele oferece. */
export function suggestedModel(agent: AgentInfo, models: { id: string }[], agentDefault: string | null): string | null {
  const hint = agent.modelHint;
  const hinted = hint ? models.find(m => m.id.toLowerCase().includes(hint)) : undefined;
  return hinted?.id ?? agentDefault ?? models[0]?.id ?? null;
}

export const agentName = (id: AgentId) => agentById.get(id)?.name ?? "IA";
