import antigravityLogo from "@/assets/agents/antigravity.svg";
import claudeLogo from "@/assets/agents/claude.svg";
import claudeCodeLogo from "@/assets/agents/claude-code.svg";
import codexLogo from "@/assets/agents/codex.svg";
import copilotLogo from "@/assets/agents/copilot.svg";
import cursorLogo from "@/assets/agents/cursor.svg";
import geminiLogo from "@/assets/agents/gemini.svg";
import openaiLogo from "@/assets/agents/openai.svg";
import opencodeLogo from "@/assets/agents/opencode.svg";
import { texts } from "@/i18n";

/**
 * Agentes de IA que a pessoa já tem (ou instala) no computador. O OpenDoo roda o programa oficial com o login que a
 * própria pessoa fez nele e entrega a ação inteira; nunca pega o token da assinatura. Ver src-tauri/src/agents.rs.
 */
export type AgentId = "antigravity" | "claude-code" | "codex" | "copilot" | "opencode" | "cursor";

export interface AgentInfo {
  id: AgentId;
  /** O nome que a pessoa conhece: a IA da conta dela (ChatGPT, Gemini, Claude), não o programa que roda por trás. */
  name: string;
  /** O programa oficial que o OpenDoo instala e roda com essa conta. Aparece como "via Codex", sem esconder nada. */
  program: string;
  /** Quem faz o programa, para a frase "o programa oficial da OpenAI". */
  by: string;
  /** Qual conta paga o uso. */
  plan: string;
  /** O logo de quem a pessoa reconhece: a marca da IA quando o OpenDoo tem o arquivo dela, senão o do programa. */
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
   * O modelo que o OpenDoo sugere: o primeiro da lista do agente cujo id contém este trecho. Sem ele (ou sem
   * nenhum que combine), vale o padrão do próprio agente.
   */
  modelHint?: string;
  install: { page: string; command?: string };
  /**
   * De onde o OpenDoo baixa o agente quando a pessoa clica em Instalar (src-tauri/src/agent_install.rs), e se a fonte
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

const t = texts({
  en: {
    codexBy: "from OpenAI",
    codexPlan: "ChatGPT account",
    codexSignIn: "Sign in with ChatGPT",
    codexFrom: "from OpenAI's npm",
    antigravityBy: "from Google",
    antigravityPlan: "Google account, with a free plan",
    antigravitySignIn: "Sign in with Google",
    antigravityFrom: "from Google's GitHub",
    claudeBy: "from Anthropic",
    claudePlan: "Claude Pro, Max or API",
    claudeSignIn: "Sign in with Claude",
    claudeApi: "Use an API account",
    claudeNoticeTitle: "About using your Claude subscription",
    claudeNoticeText:
      "Anthropic lets you sign in to Claude Code with your subscription, but hasn't confirmed its use through other apps, and already changed how that use is billed in 2026. With an API account there's no doubt: you pay Anthropic only for what you use.",
    claudeFrom: "from Anthropic's npm",
    copilotBy: "from GitHub",
    copilotPlan: "GitHub account",
    copilotSignIn: "Sign in with GitHub",
    copilotFrom: "from GitHub's npm",
    cursorBy: "from Cursor",
    cursorPlan: "Cursor account",
    cursorSignIn: "Sign in with Cursor",
    cursorFrom: "from Cursor's website",
    opencodeBy: "from the OpenCode project",
    opencodePlan: "OpenCode paid plan or your own key",
    opencodeFrom: "from OpenCode's npm",
    ai: "AI",
  },
  "pt-BR": {
    codexBy: "da OpenAI",
    codexPlan: "Conta do ChatGPT",
    codexSignIn: "Entrar com ChatGPT",
    codexFrom: "do npm da OpenAI",
    antigravityBy: "do Google",
    antigravityPlan: "Conta Google, com plano grátis",
    antigravitySignIn: "Entrar com Google",
    antigravityFrom: "do GitHub do Google",
    claudeBy: "da Anthropic",
    claudePlan: "Claude Pro, Max ou API",
    claudeSignIn: "Entrar com Claude",
    claudeApi: "Usar uma conta da API",
    claudeNoticeTitle: "Sobre usar a assinatura do Claude",
    claudeNoticeText:
      "A Anthropic deixa você entrar no Claude Code com a sua assinatura, mas não confirmou o uso por outros apps, e já mudou a cobrança desse uso em 2026. Com uma conta da API não há dúvida: você paga à Anthropic só o que usar.",
    claudeFrom: "do npm da Anthropic",
    copilotBy: "do GitHub",
    copilotPlan: "Conta GitHub",
    copilotSignIn: "Entrar com GitHub",
    copilotFrom: "do npm do GitHub",
    cursorBy: "da Cursor",
    cursorPlan: "Conta Cursor",
    cursorSignIn: "Entrar com Cursor",
    cursorFrom: "do site da Cursor",
    opencodeBy: "do projeto OpenCode",
    opencodePlan: "Plano pago do OpenCode ou chave própria",
    opencodeFrom: "do npm do OpenCode",
    ai: "IA",
  },
  es: {
    codexBy: "de OpenAI",
    codexPlan: "Cuenta de ChatGPT",
    codexSignIn: "Iniciar sesión con ChatGPT",
    codexFrom: "del npm de OpenAI",
    antigravityBy: "de Google",
    antigravityPlan: "Cuenta de Google, con plan gratis",
    antigravitySignIn: "Iniciar sesión con Google",
    antigravityFrom: "del GitHub de Google",
    claudeBy: "de Anthropic",
    claudePlan: "Claude Pro, Max o API",
    claudeSignIn: "Iniciar sesión con Claude",
    claudeApi: "Usar una cuenta de la API",
    claudeNoticeTitle: "Sobre usar la suscripción de Claude",
    claudeNoticeText:
      "Anthropic te deja iniciar sesión en Claude Code con tu suscripción, pero no confirmó su uso desde otras apps, y ya cambió el cobro de ese uso en 2026. Con una cuenta de la API no hay duda: le pagas a Anthropic solo lo que uses.",
    claudeFrom: "del npm de Anthropic",
    copilotBy: "de GitHub",
    copilotPlan: "Cuenta de GitHub",
    copilotSignIn: "Iniciar sesión con GitHub",
    copilotFrom: "del npm de GitHub",
    cursorBy: "de Cursor",
    cursorPlan: "Cuenta de Cursor",
    cursorSignIn: "Iniciar sesión con Cursor",
    cursorFrom: "del sitio de Cursor",
    opencodeBy: "del proyecto OpenCode",
    opencodePlan: "Plan pago de OpenCode o clave propia",
    opencodeFrom: "del npm de OpenCode",
    ai: "IA",
  },
});

/** Os textos ficam em getters: os objetos são os mesmos de sempre e cada leitura sai no idioma de agora. */
export const agents: AgentInfo[] = [
  {
    id: "codex",
    name: "ChatGPT",
    program: "Codex",
    get by() {
      return t().codexBy;
    },
    get plan() {
      return t().codexPlan;
    },
    logo: openaiLogo,
    programLogo: codexLogo,
    tint: "#7a5af8",
    signIn: {
      get label() {
        return t().codexSignIn;
      },
    },
    modelHint: "luna",
    install: { page: "https://learn.chatgpt.com/docs/codex/cli", command: "npm install -g @openai/codex" },
    download: {
      get from() {
        return t().codexFrom;
      },
      checked: true,
    },
    approvals: "after",
    featured: true,
  },
  {
    id: "antigravity",
    name: "Gemini",
    program: "Antigravity",
    get by() {
      return t().antigravityBy;
    },
    get plan() {
      return t().antigravityPlan;
    },
    logo: geminiLogo,
    programLogo: antigravityLogo,
    tint: "#4285f4",
    signIn: {
      get label() {
        return t().antigravitySignIn;
      },
    },
    modelHint: "hydrogen",
    install: { page: "https://antigravity.google/download" },
    download: {
      get from() {
        return t().antigravityFrom;
      },
      checked: true,
    },
    approvals: "live",
    featured: true,
  },
  {
    id: "claude-code",
    name: "Claude",
    program: "Claude Code",
    get by() {
      return t().claudeBy;
    },
    get plan() {
      return t().claudePlan;
    },
    logo: claudeLogo,
    programLogo: claudeCodeLogo,
    tint: "#d97757",
    signIn: {
      get label() {
        return t().claudeSignIn;
      },
      get api() {
        return t().claudeApi;
      },
    },
    // Ver D-014: a página legal do Claude Code permite, a do Agent SDK ainda pede aprovação, e a cobrança já mudou em 2026.
    notice: {
      get title() {
        return t().claudeNoticeTitle;
      },
      get text() {
        return t().claudeNoticeText;
      },
    },
    modelHint: "sonnet",
    install: { page: "https://code.claude.com/docs", command: "irm https://claude.ai/install.ps1 | iex" },
    download: {
      get from() {
        return t().claudeFrom;
      },
      checked: true,
    },
    approvals: "after",
    featured: true,
  },
  {
    // "GitHub Copilot", e não só "Copilot": o Copilot que vem no Windows é outro produto, da Microsoft.
    id: "copilot",
    name: "GitHub Copilot",
    program: "Copilot CLI",
    get by() {
      return t().copilotBy;
    },
    get plan() {
      return t().copilotPlan;
    },
    logo: copilotLogo,
    tint: "#8b5cf6",
    signIn: {
      get label() {
        return t().copilotSignIn;
      },
    },
    install: { page: "https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli", command: "npm install -g @github/copilot" },
    download: {
      get from() {
        return t().copilotFrom;
      },
      checked: true,
    },
    approvals: "live",
    featured: true,
  },
  {
    id: "cursor",
    name: "Cursor",
    program: "Cursor CLI",
    get by() {
      return t().cursorBy;
    },
    get plan() {
      return t().cursorPlan;
    },
    logo: cursorLogo,
    tint: "#0ea5e9",
    signIn: {
      get label() {
        return t().cursorSignIn;
      },
    },
    install: { page: "https://cursor.com/cli" },
    download: {
      get from() {
        return t().cursorFrom;
      },
      checked: false,
    },
    approvals: "live",
  },
  {
    id: "opencode",
    name: "OpenCode",
    program: "OpenCode",
    get by() {
      return t().opencodeBy;
    },
    get plan() {
      return t().opencodePlan;
    },
    logo: opencodeLogo,
    tint: "#64748b",
    signIn: null,
    install: { page: "https://opencode.ai/download", command: "npm install -g opencode-ai" },
    download: {
      get from() {
        return t().opencodeFrom;
      },
      checked: true,
    },
    approvals: "live",
  },
];

export const agentById = new Map(agents.map(a => [a.id, a]));

/** O modelo que o OpenDoo sugere para o agente, dentre os que ele oferece. */
export function suggestedModel(agent: AgentInfo, models: { id: string }[], agentDefault: string | null): string | null {
  const hint = agent.modelHint;
  const hinted = hint ? models.find(m => m.id.toLowerCase().includes(hint)) : undefined;
  return hinted?.id ?? agentDefault ?? models[0]?.id ?? null;
}

export const agentName = (id: AgentId) => agentById.get(id)?.name ?? t().ai;
