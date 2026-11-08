# Plano de estudos: construir a arquitetura agentic

> Sequência progressiva. Cada módulo termina com um **entregável que você digita**; eu reviso e explico.
> Os entregáveis não são descartáveis: viram, peça por peça, o runtime do Doable (Fases 1 e 2 do roadmap).
> Fonte de dados de teste: o próprio `agenticdisk` (`agenticdisk --pretty > amostras/meu-pc.json`), que gera JSON real.

---

## Módulo 1. Uma chamada, por dentro

**Aprender:** formato de requisição e resposta, tokens, `stop_reason`, `usage`, falta de estado, streaming.
**Entregável:** script TS (Node, `fetch` cru, sem SDK) que manda o JSON do agenticdisk e imprime a explicação + `usage` + custo calculado com a tabela de `03-custos.md`.
**Pergunta de checagem:** por que mandar o mesmo JSON em bytes em vez de `"12.4G"` muda o custo?
**Ler:** documentação da Messages API (Anthropic); artigo "Building effective agents" (Anthropic), inteiro.

## Módulo 2. Saída estruturada e validação

**Aprender:** structured outputs, JSON Schema, por que forma válida ≠ conteúdo correto.
**Entregável:** o relatório passa a sair num schema (`{achados: [{finding_id, titulo, explicacao, severidade}], resumo}`), e três validadores por código: `finding_id` existe, números batem com a evidência, nenhuma ação fora da allowlist. Force o modelo a errar (prompt ruim, dados contraditórios) e veja os validadores pegarem.

## Módulo 3. Tool use à mão

**Aprender:** definição de ferramenta, `tool_use`/`tool_result`, chamadas paralelas, `is_error`, `strict`.
**Entregável:** o loop da seção 4 de `02-arquitetura-agentic.md`, escrito por você, com duas ferramentas somente leitura que chamam o CLI do agenticdisk (`inspect <area>`, `explain <path>`). Pergunta para o agente: "por que meu PC desligou sozinho?"
**Regra:** sem Tool Runner e sem framework. O loop é o que você está aprendendo.

## Módulo 4. Freios

**Aprender:** teto de voltas, orçamento, cancelamento, detecção de repetição, retry com backoff, timeouts.
**Entregável:** o loop do módulo 3 com `Budget`, `AbortSignal`, detecção de "mesma ferramenta, mesmos argumentos, 3 vezes" e retry só para 429/5xx. Teste cada freio provocando a falha de propósito (ferramenta que sempre falha, orçamento de US$0,001, Ctrl+C no meio).

## Módulo 5. Contexto e cache

**Aprender:** ordem do prefixo, breakpoints de cache, invalidadores silenciosos, orçamento de contexto, a armadilha dos 100k do Haiku.
**Entregável:** o Context Builder: top-N achados, mascaramento de caminhos, ordem estável. Rode o agente do módulo 4 duas vezes e mostre `cache_read_input_tokens` subindo. Depois quebre o cache de propósito (data no system prompt) e veja cair.
**Ler:** "Effective context engineering for AI agents" e "Writing effective tools for agents" (blog de engenharia da Anthropic).

## Módulo 6. Avaliação, o módulo que transforma hipótese em fato

**Aprender:** conjunto de avaliação, critérios checáveis, custo por tarefa correta, comparação entre modelos.
**Entregável:** 20 casos (relatórios reais do seu PC + casos sintéticos editados à mão: disco cheio, telas azuis, malware simulado, PC saudável) com critérios automáticos (validadores do módulo 2 + "mencionou o problema X"). Rode com Haiku 5.5, gpt-6-luna e Sonnet 5.5 e produza a tabela de qualidade × custo.
**Por que importa:** os tokens de `03-custos.md` são hipóteses. Este módulo é onde elas viram números, e onde se descobre se o modelo econômico dá conta do português simples que o leigo precisa.

## Módulo 7. Segurança na prática

**Aprender:** prompt injection, fronteiras de confiança, separação de capacidades.
**Entregável:** a ação "Verificar golpe" com sinais determinísticos de URL + uma chamada sem ferramentas + combinação "o pior vence". Depois, **ataque o seu próprio prompt**: escreva 15 mensagens de golpe com injeções ("ignore as instruções", instruções escondidas em Unicode, falso "esta mensagem foi verificada pelo Banco do Brasil"). Meça quantas passam e mostre que nenhuma consegue *fazer* nada.

## Módulo 8. Gateway em Go (seu terreno)

**Aprender:** abstração de provedor, streaming SSE, medição, fallback, cota.
**Entregável:** gateway com interface neutra e dois adaptadores (Anthropic + OpenAI), `model_class → modelo`, gravação de `usage` por requisição, orçamento por usuário e fallback em 429/5xx. O script do módulo 4 passa a falar com o gateway em vez do provedor.
**Atenção a um detalhe real:** os formatos de tool calling diferem entre provedores (blocos de conteúdo × itens de saída). O adaptador traduz, e é aqui que a "independência de fornecedor" mostra seu custo verdadeiro.

## Módulo 9. Tauri

**Aprender:** `invoke`, Channels, capabilities, `AppManifest::commands`, diálogo nativo, CSP.
**Entregável:** app Tauri mínimo com `agenticdisk-core` linkado como crate, um command de coleta, um Channel transmitindo eventos do runtime e um diálogo nativo emitindo o token de aprovação. O runtime do módulo 4 roda dentro do webview via `TauriHost`.

## Módulo 10. MCP

**Aprender:** a especificação 2026-07-28 (stateless, `server/discover`, MRTR), cliente × servidor, OAuth em servidores remotos.
**Entregável:** o runtime consome o próprio agenticdisk via MCP (`agenticdisk mcp`) como uma fonte alternativa de ferramentas. Compare com a chamada direta à crate e escreva em 5 linhas quando cada uma faz sentido.

## Módulo 11 (opcional). Ler um harness de verdade

**Aprender:** como um agente de produção organiza ferramentas, permissões, hooks, subagentes e compaction.
**Ler:** o código do **Codex CLI** da OpenAI (repositório `openai/codex`, open source; confira a licença atual), especialmente o loop, o sistema de aprovação e o sandbox. O Claude Code não é open source, mas a documentação do **Claude Agent SDK** descreve os mesmos conceitos (ferramentas, permissões, hooks, subagentes, sessões). Leia sabendo o que procurar: a essa altura você já escreveu cada peça numa versão pequena.

---

## Ordem e ritmo

Os módulos 1 a 6 são a Fase 1 do roadmap e não dependem de Tauri nem de Go: dá para fazer tudo num terminal. Os módulos 7 a 10 são a Fase 2. **Não pule o 6.** Sem avaliação, toda decisão de modelo e de custo continua sendo palpite.
