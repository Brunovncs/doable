import { lang, texts } from "@/i18n";
import { errorText } from "./bridge";

const t = texts({
  en: {
    context: "The conversation got too big for the model's memory. Start a new conversation; with the local AI, you can also increase the context size in its settings.",
    node: "Node.js isn't installed on this computer, and this tool needs it. Install the LTS version from nodejs.org and try again.",
    empty: "Something went wrong, with no more details.",
    refused: "The local AI program didn't respond. Check that LM Studio or Ollama is open, with the server turned on.",
    key: "The access key was refused. Check the key or connect the account again.",
    credits: "The account is out of credits. Add credits and try again.",
    rate: "The usage limit has been reached for now. Wait a moment and try again.",
    timeout: "The response took too long. Try again in a moment.",
    offline: "No internet connection. Check your network and try again.",
    wrong: "Something went wrong: ",
  },
  "pt-BR": {
    context: "A conversa ficou grande demais para a memória do modelo. Comece uma conversa nova; com a IA local, também dá para aumentar o tamanho do contexto nas configurações dela.",
    node: "O Node.js não está instalado neste computador, e esta ferramenta precisa dele. Instale a versão LTS em nodejs.org e tente de novo.",
    empty: "Algo deu errado, sem mais detalhes.",
    refused: "O programa de IA local não respondeu. Confira se o LM Studio ou o Ollama está aberto, com o servidor ligado.",
    key: "A chave de acesso foi recusada. Confira a chave ou conecte a conta de novo.",
    credits: "Acabaram os créditos da conta. Adicione créditos e tente de novo.",
    rate: "O limite de uso foi atingido por agora. Espere alguns instantes e tente de novo.",
    timeout: "A resposta demorou demais. Tente de novo em instantes.",
    offline: "Sem conexão com a internet. Confira a rede e tente de novo.",
    wrong: "Algo deu errado: ",
  },
  es: {
    context: "La conversación se volvió demasiado grande para la memoria del modelo. Empieza una conversación nueva; con la IA local, también puedes aumentar el tamaño del contexto en su configuración.",
    node: "Node.js no está instalado en esta computadora, y esta herramienta lo necesita. Instala la versión LTS desde nodejs.org e inténtalo de nuevo.",
    empty: "Algo salió mal, sin más detalles.",
    refused: "El programa de IA local no respondió. Revisa que LM Studio u Ollama esté abierto, con el servidor encendido.",
    key: "La clave de acceso fue rechazada. Revisa la clave o vuelve a conectar la cuenta.",
    credits: "La cuenta se quedó sin créditos. Agrega créditos e inténtalo de nuevo.",
    rate: "Se alcanzó el límite de uso por ahora. Espera unos instantes e inténtalo de nuevo.",
    timeout: "La respuesta tardó demasiado. Inténtalo de nuevo en unos instantes.",
    offline: "Sin conexión a internet. Revisa la red e inténtalo de nuevo.",
    wrong: "Algo salió mal: ",
  },
});

/**
 * O erro que vai para a tela, em linguagem de leigo e no idioma do app. O Rust já traduz boa parte
 * (src-tauri/src/cloud.rs, `http_error`), mas o que vem cru do programa de IA, do Node ou da rede chega em inglês e
 * com código. Mensagem que o Rust já traduziu passa como veio; o resto fica legível, sem pilha nem JSON.
 */
export function friendlyError(raw: unknown): string {
  const s = t();
  const text = errorText(raw).trim();
  const low = text.toLowerCase();

  if (contextOverflow(low)) return s.context;
  if (
    /não achei o node|o node\.js está instalado\?|is node\.js installed\?|está instalado node\.js\?|node(\.js)? (was )?not found|'(node|npx)' is not recognized|spawn npx|enoent.*\bnpx\b|\bnpx\b[\s\S]*\bnode\.js\b/i.test(text)
  )
    return s.node;
  if (!text) return s.empty;
  // O que o Rust já traduziu traz o nome do programa ou do provedor; fica como está, sem a sigla técnica.
  if (looksPortuguese(text) || looksSpanish(text)) return plainMcp(text);

  if (/econnrefused|connection refused|actively refused/i.test(text)) return s.refused;
  if (/\b(401|403)\b|unauthori[sz]ed|forbidden|invalid.{0,10}api.?key|incorrect api key/i.test(text)) return s.key;
  if (/\b402\b|insufficient.{0,10}(credit|quota|balance)|payment required/i.test(text)) return s.credits;
  if (/\b429\b|rate.?limit|too many requests/i.test(text)) return s.rate;
  if (/timed? ?out|timeout/i.test(text)) return s.timeout;
  if (/enotfound|getaddrinfo|dns|network is unreachable|enetunreach|offline|no internet|failed to fetch|error sending request/i.test(text)) return s.offline;
  // Em inglês, uma frase pronta (o Rust traduzido) não distingue do erro cru pelo idioma: vale a forma de frase.
  if (lang() === "en" && looksLikeSentence(text)) return plainMcp(text);
  return legible(text, s.wrong);
}

/** O pedido não coube no contexto do modelo. O runner tenta de novo com o histórico resumido antes de desistir. */
export const isContextError = (raw: unknown) => contextOverflow(errorText(raw).toLowerCase());

/** LM Studio, llama.cpp, Ollama e os provedores avisam o contexto cheio cada um de um jeito. */
function contextOverflow(low: string): boolean {
  return (
    /context (length|window|size)|maximum context|n_ctx|exceeds? the context|context overflow|prompt is too long|tokens to keep|reduce the length of the messages/.test(low) ||
    /contexto (estourou|cheio|lleno|se llenó)|memória do modelo|memoria del modelo|model's memory/.test(low)
  );
}

const looksPortuguese = (text: string) => /[ãõçáéíóúâêô]|\b(não|você|erro|falh|conex|tente|modelo)\b/i.test(text);

const looksSpanish = (text: string) => /[ñ¿¡]|\b(no pude|intenta|inténtalo|revisa|conexión|falló)\b/i.test(text);

/** Uma linha só, com maiúscula no começo e pontuação no fim, sem JSON nem prefixo de biblioteca ("Error: "). */
const looksLikeSentence = (text: string) => /^[A-Z][^\n{}]*[.!?)]$/.test(text) && !/^[\w:]+:\s/.test(text);

/** "Este MCP" das mensagens do Rust vira o nome que a pessoa conhece. */
const plainMcp = (text: string) => text.replace(/\bEste MCP\b/g, lang() === "es" ? "Esta herramienta" : "Esta ferramenta").replace(/\bThis MCP\b/g, "This tool");

/** Tira o que não ajuda a pessoa (JSON, pilha, prefixos de biblioteca) e deixa uma frase curta. */
function legible(text: string, prefix: string): string {
  const firstLine = text.split(/\r?\n/).find(line => line.trim() && !/^\s*at\s/.test(line)) ?? text;
  const clean = firstLine
    .replace(/^(error|reqwest::error|tauri error):\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const short = clean.length > 240 ? `${clean.slice(0, 237)}...` : clean;
  return `${prefix}${short}`;
}
