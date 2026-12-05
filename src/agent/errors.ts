import { errorText } from "./bridge";

/**
 * O erro que vai para a tela, em português de leigo. O Rust já traduz boa parte (src-tauri/src/cloud.rs,
 * `http_error`), mas o que vem cru do programa de IA, do Node ou da rede chega em inglês e com código. Mensagem que
 * já está em português passa como veio; o resto fica legível, sem pilha nem JSON.
 */
export function friendlyError(raw: unknown): string {
  const text = errorText(raw).trim();
  const low = text.toLowerCase();

  if (contextOverflow(low)) return "A conversa ficou grande demais para a memória do modelo. Comece uma conversa nova; com a IA local, também dá para aumentar o tamanho do contexto nas configurações dela.";
  if (/não achei o node|o node\.js está instalado\?|node(\.js)? (was )?not found|'(node|npx)' is not recognized|spawn npx|enoent.*\bnpx\b/i.test(text))
    return "O Node.js não está instalado neste computador, e esta ferramenta precisa dele. Instale a versão LTS em nodejs.org e tente de novo.";
  if (!text) return "Algo deu errado, sem mais detalhes.";
  // O que o Rust já traduziu traz o nome do programa ou do provedor; fica como está, sem a sigla técnica.
  if (looksPortuguese(text)) return text.replace(/\bEste MCP\b/g, "Esta ferramenta");

  if (/econnrefused|connection refused|actively refused/i.test(text)) return "O programa de IA local não respondeu. Confira se o LM Studio ou o Ollama está aberto, com o servidor ligado.";
  if (/\b(401|403)\b|unauthori[sz]ed|forbidden|invalid.{0,10}api.?key|incorrect api key/i.test(text)) return "A chave de acesso foi recusada. Confira a chave ou conecte a conta de novo.";
  if (/\b402\b|insufficient.{0,10}(credit|quota|balance)|payment required/i.test(text)) return "Acabaram os créditos da conta. Adicione créditos e tente de novo.";
  if (/\b429\b|rate.?limit|too many requests/i.test(text)) return "O limite de uso foi atingido por agora. Espere alguns instantes e tente de novo.";
  if (/timed? ?out|timeout/i.test(text)) return "A resposta demorou demais. Tente de novo em instantes.";
  if (/enotfound|getaddrinfo|dns|network is unreachable|enetunreach|offline|no internet|failed to fetch|error sending request/i.test(text))
    return "Sem conexão com a internet. Confira a rede e tente de novo.";
  return legible(text, "Algo deu errado: ");
}

/** O pedido não coube no contexto do modelo. O runner tenta de novo com o histórico resumido antes de desistir. */
export const isContextError = (raw: unknown) => contextOverflow(errorText(raw).toLowerCase());

/** LM Studio, llama.cpp, Ollama e os provedores avisam o contexto cheio cada um de um jeito. */
function contextOverflow(low: string): boolean {
  return (
    /context (length|window|size)|maximum context|n_ctx|exceeds? the context|context overflow|prompt is too long|tokens to keep|reduce the length of the messages/.test(low) ||
    /contexto (estourou|cheio)|memória do modelo/.test(low)
  );
}

const looksPortuguese = (text: string) => /[ãõçáéíóúâêô]|\b(não|você|erro|falh|conex|tente|modelo)\b/i.test(text);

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
