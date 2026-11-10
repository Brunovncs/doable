# IA local: como integrar

> Pesquisa de 08/11/2026. **Fato** tem fonte; **hipótese** precisa de teste. **Implementado de verdade no app desktop** em 08/11/2026 (seção abaixo). No navegador, o modo continua simulado.

## O que está implementado (app desktop)

| Camada | Onde | O que faz |
|---|---|---|
| Cliente da IA local | `src-tauri/src/local.rs` | Lista modelos (`/api/v1/models` do LM Studio, `/api/tags` + `/api/show` do Ollama), carrega e descarrega, baixa modelos do catálogo do LM Studio, conversa em streaming com ferramentas e cancela no meio. Só aceita endereços deste computador (loopback). |
| Hardware | `src-tauri/src/hardware.rs` | Placa de vídeo e memória dedicada pelo DXGI, RAM e processador. |
| Ferramentas nativas | `src-tauri/src/tools.rs` | Só leitura: `pc_overview`, `pc_startup` (registro e pasta Inicializar), `pc_stability` (telas azuis, desligamentos, programas que fecharam com erro, via `wevtutil`), `files_scan`, `net_adapters`, `net_dns`, `net_ping` (TCP 443, não ICMP). Caminhos com o nome da conta viram `~`. |
| Permissões | `src-tauri/build.rs` + `capabilities/default.json` | Cada comando precisa de permissão explícita (`AppManifest::commands`). |
| Loop do agente | `src/agent/runner.ts` | Monta o histórico (prompt do botão como mensagem do usuário), oferece as ferramentas dos MCPs instalados, executa, pede confirmação, junta as estatísticas. |
| Ferramentas | `src/agent/tools.ts` | Cada ferramenta é `native` (lida no PC), `sim` (MCP ainda não existe: devolve dados de demonstração marcados) ou `write` (mudaria algo: sempre pede confirmação e nesta versão não aplica nada). |
| Tela | `src/components/local/LocalSetup.tsx` | Programa (LM Studio/Ollama), status da conexão, hardware, modelos baixados com capacidades e "cabe na placa", indicados para baixar, comportamento, teste de ferramentas, endereço. |
| Conversa | `src/components/Transcript.tsx` | Raciocínio recolhível com duração, cada ferramenta com origem (lido no seu PC, simulado, Doable), tempo, pedido e resultado em JSON. Linha de estatísticas na execução (voltas, tokens, tokens/s, tempo). |

### Regras do harness que vieram dos testes

Medido com Qwen3.6-35B-A3B UD-IQ4_XS, contexto de 16 mil, sem raciocínio, no seu PC:

1. **Raciocínio desligado por padrão.** `reasoning_effort: "none"` desliga no LM Studio (testado; `chat_template_kwargs`, `reasoning: {effort}` e `/no_think` não desligam). A ação Analisar meu PC caiu de 58 s para 11 s com as mesmas ferramentas. O chat com raciocínio levou 59 s; sem, cerca de 5 s.
2. **Explicar antes de mudar, imposto em código.** Com uma ferramenta de mudança disponível, o modelo pediu a mudança sem explicar o que achou em 16 de 16 amostras, com qualquer prompt. O Doable recusa o pedido de mudança enquanto não houver uma explicação e faz a volta seguinte com `tool_choice: "none"`: 5 de 5 resumos completos.
3. **Sugerir ações encerra o chat.** Sem isso, o modelo chamava `suggest_actions` em toda volta até o limite.
4. **A IA local não é "programa pesado".** O `llama-server` aparecia como o maior consumidor de memória e o agente sugeria fechá-lo. O resultado de `pc_overview` agora separa o consumo da IA local num campo próprio.

### MCP de verdade (08/11/2026)

`src-tauri/src/mcp.rs` é um cliente MCP por stdio: sobe o servidor com `npx -y`, faz o handshake (`initialize`, `notifications/initialized`), lista as ferramentas com paginação e chama `tools/call`. Cada MCP tem cache npm e pasta de dados próprios do Doable; o agenticdisk recebe `AGENTICDISK_HOME` apontando para a pasta dele. Antes de subir um MCP, o Rust confere o Node.js deste computador contra o mínimo que o catálogo declara para o pacote (D-012). Os processos fecham junto com o app (`taskkill /T`, porque o npx abre o node como filho).

Teste com o agenticdisk 0.1.1, como se nunca tivesse sido usado neste PC (cache e pasta de dados novos), ação "Faxina segura no disco":

1. A IA conferiu os MCPs, viu que faltava o agenticdisk e pediu para instalar (MCP da comunidade). Permitido.
2. Instalado do npm em 2,7 s, 12 ferramentas. As instruções do servidor entraram no começo da conversa.
3. `pc_plan(space)` (45 s) e, como o plano não cobria tudo, `pc_disk` (164 s). Resumo com dados reais: cerca de 230 GB liberáveis, a maior parte em builds de Rust (101 GB) e no Docker (59 GB). A IA parou e perguntou o que limpar.
4. Pedido "só temporários e cache de navegadores": a IA gerou a prévia e mostrou o texto `confirm` palavra por palavra (cerca de 2 GB).
5. "sim": o Doable mostrou o pedido de confirmação com o mesmo texto. **Não permitido** no teste, para não apagar nada sem você decidir. 12 voltas, 7 min 39 s no total.

Os outros MCPs públicos do catálogo (Filesystem oficial, `mcp-fetch-server`, `open-meteo-mcp-server`) estão prontos no app, mas não foram executados: o classificador de segurança da sessão bloqueou rodar pacotes npm de terceiros pelo terminal, e eles ficam para você liberar ou testar pelo app.

### O que ainda falta

- **MCPs remotos** (HTTP/streamable) e MCPs em Python (`uvx`, que não está instalado aqui).
- **Ollama** está implementado mas não foi testado (não está instalado neste PC). O campo que desliga o raciocínio tem fallback: se o servidor recusar, o pedido vai sem ele.
- **Download de modelos** pela API do LM Studio está ligado na tela, mas não foi testado de ponta a ponta para não baixar gigabytes sem você pedir.
- **Foundry Local** saiu da lista: não tem servidor compatível testado e o SDK em Rust ficaria para depois.
- O raciocínio do Qwen sai em inglês. Fica recolhido, mas vale considerar escondê-lo por padrão para o público leigo.

## O que existe hoje (fatos)

| Runtime | Como o app fala com ele | Ferramentas (tool calling) | Observação |
|---|---|---|---|
| **LM Studio** | Servidor local compatível com OpenAI em `http://127.0.0.1:1234/v1` | Sim, para modelos treinados para usar ferramentas | Também funciona como host MCP. **Já está instalado no seu PC** (`lms.exe`), com o servidor desligado |
| **Ollama** | API própria em `127.0.0.1:11434` (`/api/chat`) | Sim: campo `tools` na requisição, `tool_calls` na resposta, inclusive em streaming | Por padrão só aceita chamadas web vindas de `127.0.0.1` e `0.0.0.0`. Outras origens exigem `OLLAMA_ORIGINS` |
| **Foundry Local** (Microsoft) | SDK em Python, JavaScript, C# e **Rust** | Sim (SDK com chat e tool calling) | GA em abril/2026. Escolhe sozinho entre placa de vídeo, NPU e processador |

## Modelos para RTX 5070 (12 GB) + 32 GB de RAM (pesquisa de 08/11/2026)

Todos os benchmarks de ferramentas abaixo foram publicados pelo próprio fabricante ou por um concorrente, então nenhum é independente. As velocidades foram medidas em RTX 4070/3060 de 12 GB, não na 5070.

| Modelo | Total / ativo | Tamanho (Q4) | Cabe em 12 GB? | Evidência de ferramentas | Português | Licença |
|---|---|---|---|---|---|---|
| **Qwen3.6-35B-A3B** | 35B / 3B (MoE) | 17,7 GB (IQ4_XS) | Não: precisa de offload dos especialistas para a RAM | O melhor da categoria em agente com MCP (MCPMark 37,0, TAU3 67,2, do fabricante) | 201 idiomas | Apache 2.0 |
| **Gemma 4 26B-A4B QAT** | 25B / 3,8B (MoE) | ~14-16 GB | Quase, com offload pequeno | Tau2 68,2% (Google), fraco em tarefas com muitas ferramentas na tabela da Qwen | Provavelmente o melhor (MMMLU 86,3) | Apache 2.0 |
| **gpt-oss-20b** | 21B / 3,6B (MoE) | 12,1 GB (MXFP4) | Quase | Tau-Bench Retail 54,8 (OpenAI) | O mais fraco (MMMLU 69,7, número da Qwen) | Apache 2.0 |
| **Qwen3.5-9B** | 9B denso | 6,6 GB | Sim, com folga | BFCL-V4 66,1, TAU2 79,1 (fabricante) | 201 idiomas | Apache 2.0 |
| **Gemma 4 12B** | 12B denso | 7-8 GB | Sim | Tau2 69,0% (Google) | Bom (MMMLU 83,4) | Apache 2.0 |

- **Velocidade relatada:** gpt-oss-20b ~55-65 tokens/s, Gemma 4 26B ~69 tokens/s, Qwen3.6-35B ~25-35 tokens/s com offload. São relatos de fonte única.
- **Descartados nesse hardware:**
  - densos de 27B (lentos com offload);
  - LFM2.5-24B (licença limita uso comercial acima de US$ 10 mi de faturamento);
  - Nemotron 3.5 Lightning (português não é idioma suportado);
  - modelos que não cabem em 32 GB.

**Para o produto, pensando além deste PC:** o computador do público leigo costuma ter 8 GB de vídeo ou menos. Lá, os candidatos são o Qwen3.5-9B e o Gemma 4 12B, que cabem inteiros na placa.

## Recomendação de arquitetura

1. **Quem fala com a IA local é o Rust, não o webview.** Assim não há problema de CORS com o Ollama, e o endereço local nunca fica exposto à interface. Um command Tauri faz a requisição (`reqwest` para `127.0.0.1`) e devolve a resposta pelo Channel, como qualquer outra chamada de modelo.
2. **"Local" é mais um provedor na mesma interface de LLM** que o gateway usa (`economy | standard | premium` → modelo). A diferença é que a requisição não sai do computador. O loop do agente, o cliente MCP, as permissões e a validação são os mesmos.
3. **Detecção real**, no lugar da simulada:
   - LM Studio: `GET http://127.0.0.1:1234/v1/models`.
   - Ollama: listar modelos pela API (`/api/tags`, na referência da API; confirmar antes de implementar).
   - Foundry Local: pelo SDK em Rust.
   - Se nenhum responder, a tela mostra como instalar o LM Studio ou o Ollama. **Não recomendo embutir um runtime e um modelo no instalador**: são gigabytes, e o LM Studio, o Ollama e o Foundry Local já resolvem a parte difícil.
4. **Checar se o modelo sabe usar ferramentas** antes de liberar o modo: um teste curto com uma ferramenta falsa na primeira configuração. Se o modelo não chamar a ferramenta, a tela avisa e sugere um dos modelos indicados.
5. **Nunca mandar para a nuvem em silêncio.** Se o modelo local falhar numa tarefa, o Doable pergunta se pode usar outro modo para aquela execução. Quem escolheu IA local escolheu privacidade.
6. **Limites diferentes:** no modo local não há custo em dólar, então o teto de cada execução é por voltas e por tempo. O contexto também é menor que o dos modelos da nuvem, e o Context Builder precisa respeitar isso.

## Armadilha encontrada no seu PC

O Windows (WMI, `AdapterRAM`) informa **4 GB** para a sua RTX 5070. O campo é de 32 bits e trava em 4 GB. Para recomendar modelo pela memória de vídeo, a detecção tem que ler a VRAM pelo DXGI no Rust, não pelo WMI.

## Teste real no seu PC (08/11/2026)

Qwen3.6-35B-A3B UD-IQ4_XS no LM Studio, contexto de 32k, offload automático. Loop com três ferramentas falsas (`mcp_list_installed`, `mcp_install`, `disk_usage`) e o prompt da ação "Analisar meu PC" (script em `docs/simulacoes/tooltest-local.py`; para rodar: `python docs/simulacoes/tooltest-local.py <id do modelo>`).

- **Ferramentas:** acertou a sequência inteira sem ajuda (listou os MCPs, instalou o que faltava, consultou o disco C) e respondeu em português simples sem inventar dados.
- **Tempo:** carregou em 26 s. As 4 voltas levaram 58 s no total, cerca de 20 tokens/s, abaixo dos 25-35 relatados. O raciocínio (thinking) ficou ligado e respondeu por boa parte da saída.
- **Memória:** 11,6 de 12 GB de VRAM e 12,3 GB de RAM privada no `llama-server`. Com Brave, VS Code e o Vite abertos, sobrou 1,1 GB de RAM livre (commit em 45,8 de 48,2 GB). Funciona, mas no limite.

## Próximo passo para testar de verdade

Ligar o servidor do LM Studio (`lms server start`) e rodar o loop do módulo 3 do plano de estudos contra `http://127.0.0.1:1234/v1` com três modelos:
- Qwen3.6-35B-A3B, pela qualidade;
- Gemma 4 26B-A4B QAT, pela velocidade e pelo português;
- gpt-oss-20b, como linha de base.

Nesse teste, compare acerto nas ferramentas, qualidade do português e tempo por volta do loop.

## Fontes

- Ollama: [FAQ (origens e porta)](https://docs.ollama.com/faq) · [Tool calling](https://docs.ollama.com/capabilities/tool-calling)
- LM Studio: [docs do app](https://lmstudio.ai/docs/app.md) · [guia do servidor compatível com OpenAI](https://www.markaicode.com/lm-studio-api-server-openai-compatible/)
- Foundry Local: [anúncio do GA (Microsoft)](https://devblogs.microsoft.com/foundry/foundry-local-ga/)
- Model cards: [Qwen3.6-35B-A3B](https://huggingface.co/Qwen/Qwen3.6-35B-A3B) · [GGUFs Unsloth](https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF) · [Gemma 4](https://ai.google.dev/gemma/docs/core/model_card_4) · [Gemma 4 26B-A4B](https://huggingface.co/google/gemma-4-26B-A4B-it) · [gpt-oss-20b](https://huggingface.co/openai/gpt-oss-20b) · [card do gpt-oss (Tau-Bench)](https://arxiv.org/pdf/2508.10925) · [Qwen3.5-9B](https://huggingface.co/Qwen/Qwen3.5-9B) · [LFM2.5 (licença)](https://www.liquid.ai/lfm-license) · [Nemotron 3.5 Lightning](https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16)
- Velocidade em 12 GB (fonte única cada): [Qwen3.6 na 4070](https://note.com/fika_semla/n/n3a62cf4f2d6f) · [Gemma 4 26B na 4070](https://carteakey.dev/blog/local-inference/gemma-4-26b-qat-mtp/) · [gpt-oss-20b, llama.cpp #15396](https://github.com/ggml-org/llama.cpp/discussions/15396)
- Nomes nos runtimes: [Ollama qwen3.6](https://ollama.com/library/qwen3.6/tags) · [Ollama gemma4](https://ollama.com/library/gemma4/tags) · [LM Studio qwen3.6](https://lmstudio.ai/models/qwen3.6) · [LM Studio gemma-4](https://lmstudio.ai/models/gemma-4)
