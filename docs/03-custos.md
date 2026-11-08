# Custos e viabilidade econômica

> Parte da proposta de planejamento (seção 8). **Preços consultados em 08/11/2026** nas páginas oficiais listadas no fim.
> Script reproduzível das simulações: `docs/simulacoes/costs.py` (`python docs/simulacoes/costs.py`).
> Tudo que é **hipótese** (contagem de tokens, perfil de uso) está marcado. Os preços são fatos; o resto é modelo.

---

## 1. Como se paga por um LLM (o essencial)

- **Entrada e saída são cobradas separadamente**, por milhão de tokens (MTok). Saída custa de 5× a 25× mais que entrada.
- **Raciocínio é saída.** Nos modelos atuais o raciocínio interno é cobrado como token de saída, mesmo quando não é exibido. Em agentes, isso costuma ser o maior item da conta depois que o cache está ligado.
- **Num loop, a entrada é reenviada a cada volta.** Um agente de 8 voltas com 6k de contexto inicial que cresce 1,5k por volta lê **90k tokens** de entrada, não 18k.
- **Prompt caching** barateia a parte repetida da entrada (prefixo idêntico): leitura entre 0,025× e 0,1× do preço normal, escrita entre 1,25× e 2×. É o que torna loops viáveis.
- **Definições de ferramentas** ocupam entrada em toda chamada (na Anthropic, +286 tokens de system prompt de tool use, mais o schema de cada ferramenta).
- **Ferramentas de servidor têm preço próprio**: busca web custa US$10 por 1.000 buscas na Anthropic e na OpenAI. Numa ação "Comparar preços" com 5 buscas, a busca custa **US$0,05, vinte vezes a parte do modelo**.

## 2. Preços (USD/MTok, 08/11/2026)

| Modelo | Entrada | Cache (leitura) | Cache (escrita 5 min) | Saída | Observação |
|---|---|---|---|---|---|
| Claude Haiku 5.5 | 0,10 | 0,01 | 0,125 | 0,50 | **Prompt acima de 100k tokens: a requisição inteira custa 5×** (0,50 / 2,50) |
| Claude Sonnet 5.5 | 2,00 | 0,10 | 2,50 | 10,00 | 1M de contexto sem sobretaxa |
| Claude Opus 5.5 | 4,00 | 0,20 | 5,00 | 20,00 | |
| Claude Fable 5.1 | 10,00 | 0,25 | 12,50 | 50,00 | Topo de linha, fora de cogitação para o Doable |
| OpenAI gpt-6-luna | 0,10 | 0,01 | sem prêmio | 0,50 | O mais barato da linha 6 |
| OpenAI gpt-6.1-terra | 1,00 | 0,05 | sem prêmio | 5,00 | |
| Gemini 3.5 Flash-Lite | 0,30 | 0,03 | armazenamento/hora | 2,50 | Free tier usa os dados para treino |
| Gemini 3.8 Flash | 0,75 | 0,075 | armazenamento/hora | 3,75 | **Dobra em 01/01/2027** (anunciado) |
| DeepSeek Flash (fora de pico) | 0,15 | 0,003 | — | 0,60 | Servidores na China: avaliar privacidade e LGPD |

Batch API (assíncrono, até 24 h): 50% de desconto em Anthropic, OpenAI e Gemini. Serve para trabalho que não precisa de resposta imediata. Quase nada no Doable é assim, então não entra nas contas.

**Duas ressalvas que mudam a comparação:**
1. **Tokenizer.** Fato: os modelos Anthropic 4.7 em diante geram ~30% mais tokens que outros para o mesmo texto. Haiku 5.5 e gpt-6-luna têm o mesmo preço por token, mas o Haiku sai ~30% mais caro por tarefa.
2. **Preço por token não é custo por tarefa.** Um modelo barato que precisa de mais voltas, ou erra e exige nova tentativa, pode sair mais caro. Só uma avaliação com tarefas reais do Doable responde isso (está no plano de estudos).

## 3. Simulações por execução

**Hipóteses de tokens** (a validar medindo `usage` nas primeiras execuções reais):

| Cenário | Desenho | Tokens |
|---|---|---|
| **S0** Verificar golpe | 1 chamada, sem ferramentas | 1,9k entrada / 0,8k saída |
| **S1** Planilha simples | Workflow: perfil determinístico → LLM planeja → código calcula → LLM escreve | 2 chamadas, 14k / 3,4k |
| **S2** Analisar meu PC | Workflow: agenticdisk coleta → 1 chamada explica | 7,5k / 2,5k |
| **S3** Agente multi-ferramenta | 8 voltas, 6 ferramentas, contexto cresce 1,5k/volta | 90k / 8k |
| **S4** Tarefa longa | 20 voltas sobre um contexto de 80k que cresce 2k/volta | 2,06M / 30k |

**Custo por execução (USD), com cache (sem cache entre parênteses):**

| Cenário | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 | gpt-6-luna | Gemini 3.5 Flash-Lite |
|---|---|---|---|---|---|
| S0 Golpe | 0,0005 (0,0006) | 0,0095 (0,0118) | 0,0190 (0,0236) | 0,0005 (0,0006) | 0,0022 (0,0026) |
| S1 Planilha | 0,0026 (0,0031) | 0,052 (0,062) | 0,104 (0,124) | 0,0025 (0,0031) | 0,011 (0,013) |
| S2 PC | 0,0018 (0,0020) | 0,035 (0,040) | 0,070 (0,080) | 0,0018 (0,0020) | 0,0078 (0,0085) |
| S3 Agente 8 voltas | 0,0063 (0,013) | 0,119 (0,260) | 0,238 (0,520) | 0,0060 (0,013) | 0,026 (0,047) |
| S4 Longa 20 voltas | 0,142 (0,747) | 0,789 (4,42) | 1,58 (8,84) | 0,046 (0,221) | 0,169 (0,693) |

O que a tabela ensina:

1. **Os workflows do MVP custam frações de centavo** num modelo econômico. Analisar o PC sai por ~US$0,002. LLM não é o gargalo econômico das ações principais.
2. **Cache importa no loop, não na chamada única.** Em S0 a S2 ele economiza 10 a 20%. Em S3 economiza ~50%, em S4 ~80%.
3. **A armadilha do Haiku acima de 100k.** Em S4 o prompt passa de 100k na 9ª volta, e dali em diante cada requisição paga 5×. O mesmo S4 com contexto de 60k em vez de 80k custa **US$0,042 em vez de US$0,142** no Haiku. Disciplina de contexto vale mais que trocar de modelo.
4. **Sonnet custa ~20× o Haiku** para o mesmo trabalho. Ele só se justifica onde o econômico comprovadamente falha.

## 4. Por usuário e por escala

**Perfis de uso (hipótese, execuções por mês):**

| Perfil | Golpe | Planilha | PC | Agente | Longa |
|---|---|---|---|---|---|
| Típico | 8 | 2 | 2 | 2 | 0,5 |
| Pesado | 20 | 8 | 4 | 10 | 4 |

**Políticas de roteamento:**
- **A, ingênua:** tudo no Sonnet 5.5, sem cache. É o "API atrás de um botão".
- **B, tudo econômico:** tudo no Haiku 5.5, com cache.
- **C, roteada (recomendada como ponto de partida):** S0 a S2 no Haiku; S3 no Haiku com 20% escalado para Sonnet; S4 no Sonnet. Tudo com cache.

**Custo de modelo por usuário ativo/mês (USD):**

| Política | Típico | Pesado | Média (85% típico / 15% pesado) |
|---|---|---|---|
| A ingênua | 3,03 | 21,17 | **5,75** |
| B econômica | 0,10 | 0,67 | **0,18** |
| C roteada | 0,47 | 3,48 | **0,92** |

**Totais mensais (USD), separando as três categorias que você pediu:**

| MAU | Infraestrutura | Execução de ferramentas | Modelo (política C) | **Total** | Por usuário |
|---|---|---|---|---|---|
| 100 | 7,38 | ~0 | 91,78 | **99** | 0,99 |
| 1.000 | 32,38 | ~0 | 917,79 | **950** | 0,95 |
| 10.000 | 51,78 | ~0 | 9.177,91 | **9.230** | 0,92 |

Para comparação, a política A custaria US$57.499/mês em 10.000 MAU, e a B, US$1.819.

**Composição da infraestrutura (preços verificados):**
- Gateway Go: 2 máquinas Fly.io `shared-cpu-1x` 512 MB (US$3,69 cada) até 1.000 MAU; 2× `shared-cpu-2x` 2 GB (US$13,39 cada) em 10.000. O gateway é um proxy fino. Quem gasta CPU é o provedor do modelo.
- Banco e auth: Supabase Free (50k MAU de auth, 500 MB) com 100 MAU; Pro (US$25/mês, 100k MAU) a partir de 1.000. O Free pausa após 1 semana sem uso, o que só é aceitável em teste.
- Pacotes de ações: Cloudflare R2. O free tier (10 GB, egress grátis) cobre o catálogo inicial.

**Execução de ferramentas ≈ 0** porque as ferramentas do MVP rodam **na máquina do usuário** (agenticdisk, rede, arquivos). Esse é um diferencial estrutural de custo contra agentes que rodam na nuvem, como Manus e o "Computer" da Perplexity, onde cada sessão paga um container. A exceção são as ferramentas remotas: busca web (US$10/1.000), reputação de URL e speed test. Os preços dessas duas últimas ainda não foram levantados. Elas entram no orçamento da ação que as usa.

**Fora da tabela (custos reais, a levantar):** taxa de meio de pagamento e impostos no Brasil, domínio (~R$40/ano), e-mail transacional, suporte, aquisição de usuários. E assinatura de código, que tem um problema próprio (seção 6).

## 5. O que a simulação diz sobre o modelo de negócio

**Fato da simulação:** 85% do custo da política C vem de S4. As ações comuns custam centavos por mês por usuário. **O custo do Doable é decidido por quanto trabalho longo e agentic você deixa cada plano fazer**, não pelo número de cliques.

**Recomendação (hipótese a testar):**

| Plano | O que inclui | Custo de modelo estimado |
|---|---|---|
| **Grátis** | Ações determinísticas ilimitadas (coleta, limpeza segura, relatórios sem texto gerado) + explicações por LLM econômico com franquia (ex.: 40 execuções/mês) + "Investigar mais" limitado (ex.: 3/mês) | ~US$0,10/usuário/mês (perfil típico, política B) |
| **Plus** (assinatura) | Franquia alta de ações + agentes com teto + tarefas longas dentro de uma franquia mensal | ~US$1 a 3,50/usuário/mês (C, típico a pesado) |
| **Créditos avulsos** | Só para tarefas pesadas acima da franquia, com preço mostrado **antes** de rodar | Repassado com margem |

Por que assinatura com franquia em vez de créditos como modelo principal: o leigo não sabe o que é um crédito, e a cobrança por crédito é a crítica mais repetida a Manus, Perplexity e Genspark. Internamente tudo é medido em dólar por execução. Para o usuário, aparece "incluído no seu plano" ou "esta tarefa custa R$X".

**Contra-argumento a essa recomendação:** público geral no Brasil paga pouca assinatura de software, e o Noah já cobra US$8,99/mês só pelo reparo de PC. Talvez a receita esteja menos no consumidor final e mais em **técnicos de informática** (o "Meu Kit de Técnico"), que atendem dezenas de PCs e teriam motivo para pagar. Isso é hipótese de público, discutida em `01-proposta.md` §4.

## 6. Controles de custo que entram no runtime desde o dia 1

1. **Orçamento por execução** declarado no manifesto (`budget.usd`), checado **antes** de cada chamada. Estourou, para com o que tem e explica.
2. **Orçamento por usuário/mês** no gateway, por plano. É o único lugar confiável: o app pode ser adulterado.
3. **Teto de voltas** e detecção de repetição (seção 11 de `02-arquitetura-agentic.md`).
4. **Teto de contexto por passo**, abaixo de 100k quando o modelo for Haiku 5.5.
5. **Medição de tudo:** `usage` de cada chamada gravado por ação, versão e modelo. Sem isso as hipóteses de tokens acima nunca viram fatos.
6. **Estimativa antes de rodar** para tarefas pesadas: o runtime estima pelo histórico da própria ação e mostra o valor.
7. **Classe de modelo, não modelo.** As ações pedem `economy | standard | premium`. Trocar de provedor, ou reagir a um aumento de preço como o do Gemini Flash em 01/01/2027, é configuração do gateway.

## 7. Provedores e independência de fornecedor

- **Gateway próprio em Go com interface neutra** (recomendado). Você implementa 2 adaptadores (Anthropic + um segundo provedor) e ganha roteamento, fallback, orçamento e medição no seu código.
- **OpenRouter como adaptador**, não como arquitetura. Fato: não cobra markup sobre os modelos, mas cobra 5,5% na compra de créditos. Útil para testar modelos rapidamente sem uma conta em cada provedor.
- **Modelos locais** (Ollama, ou modelos do próprio Windows): custo marginal zero e privacidade total. Porém PC de público geral muitas vezes não tem GPU, o download tem gigabytes e a qualidade varia. **Recomendação:** a interface do gateway prevê um provedor "local" desde já, mas ele não entra no MVP. O primeiro candidato é "Verificar golpe" offline, que é curto e sensível.

## 8. Fontes (consultadas em 08/11/2026)

- Anthropic: https://platform.claude.com/docs/en/about-claude/pricing · https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- OpenAI: https://developers.openai.com/api/docs/pricing
- Google: https://aistudio.google.com/docs/pricing · https://aistudio.google.com/docs/caching
- OpenRouter: https://openrouter.ai/pricing · https://openrouter.ai/docs/faq
- DeepSeek: https://api-docs.deepseek.com/quick_start/pricing.md
- Fly.io: https://docs.fly.io/about/pricing · Supabase: https://supabase.com/pricing · Cloudflare R2: https://developers.cloudflare.com/r2/pricing/
- Azure Artifact Signing: https://prices.azure.com/api/retail/prices · https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
- SmartScreen: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation
