# Doable: proposta de planejamento

> Versão 0.1 · 08/11/2026 · status: **proposta para revisão, nada implementado**.
> Documentos irmãos: `02-arquitetura-agentic.md` (seção 7 em profundidade), `03-custos.md` (seção 8 com simulações), `04-plano-de-estudos.md`, `decisoes.md` (o que está decidido, proposto e em aberto).
> Convenção: **Fato** (verificável, com fonte), **Hipótese** (precisa ser testada), **Recomendação** (minha opinião, com o motivo).

---

## 1. Resumo executivo

O Doable é um app desktop (Windows primeiro) cuja home é uma **caixa de ferramentas de ações**, não um chat. Cada ação resolve um problema concreto ("Analisar meu PC", "Verificar se esta mensagem é golpe") e segue um fluxo projetado: coleta automática de contexto, ferramentas determinísticas, IA só onde ela agrega, validação independente do modelo e aprovação explícita antes de qualquer mudança.

A tese técnica e econômica em uma frase: **a maior parte de "resolver um problema com IA" não precisa de IA, e o pedaço que precisa custa frações de centavo quando é desenhado como workflow.** A simulação de custos mostra a ação principal custando ~US$0,002 por execução num modelo econômico. O custo de verdade está nas tarefas longas e agentic, que o produto controla por plano.

O ativo mais valioso já existe: o **`agenticdisk`** (`projects/agenticdisk`), um motor Rust de diagnóstico e limpeza segura de Windows com `plan → preview → apply → undo`. Ele cobre duas das cinco ações candidatas e já implementa o modelo de segurança que o Doable precisa generalizar.

**Recomendação central:** MVP com duas ações ("Analisar meu PC" e "Verificar golpe") sobre um runtime de ações pequeno e bem projetado. Marketplace, mobile e web ficam para depois que uma ação provar que as pessoas voltam para ela.

---

## 2. Análise crítica e riscos

Você pediu crítica, então começo pelo que pode matar o produto, em ordem de gravidade.

### R1. Distribuição e confiança são o problema número 1, não a arquitetura

- **Fato:** um app que lê o PC inteiro, vindo de um desenvolvedor desconhecido, enfrenta a barreira de confiança mais alta que existe para o público geral.
- **Fato (Microsoft, 2026):** nenhum certificado (OV, EV ou Azure Artifact Signing) elimina o aviso do SmartScreen antes de o app acumular reputação ("semanas e centenas de instalações limpas"). **Só a Microsoft Store elimina.**
- **Fato:** o Azure Artifact Signing, o caminho barato (US$9,99/mês), **não aceita organizações nem pessoas físicas no Brasil**.
- **Implicação:** o canal de distribuição no Windows é uma decisão de arquitetura (afeta updater, empacotamento e pagamento), não um detalhe de lançamento. Está em aberto em `decisoes.md`.

### R2. Os sistemas e os grandes estão absorvendo a proposta

Fatos do levantamento competitivo (nov/2026):
- **ChatGPT desktop** (Windows, todos os planos, inclusive o grátis) já mexe em arquivos e apps locais com computer use e tem um diretório de plugins. Se a OpenAI puser "ações sugeridas" na home, apaga a diferença mais visível do Doable.
- **Windows** já tem agente no Settings (só Copilot+ PCs, só inglês), servidores MCP do Explorer e do Settings, Agent Workspace e uma Agent Store anunciada no Build 2026. Contraponto: a Microsoft recuou no Copilot para consumidor em 2026 depois da reação negativa, e a execução está fragmentada.
- **Claude Cowork** tem a mesma arquitetura (pacotes de skills e conectores sobre um agente, no Windows), hoje paga e voltada a profissionais.
- **Noah** (onnoah.app) faz exatamente "diagnóstico de PC com preview e aprovação" no Windows, a US$8,99/mês.

**Implicação:** "ações com IA" não é um fosso. Os candidatos a fosso estão na seção 3.

### R3. Amplitude sem identidade

"Make anything doable" com ações de PC, planilha, preços, golpe e viagem é amplo demais para alguém entender em 5 segundos o que o app faz. Produtos generalistas para consumidor perdem para o generalista grátis (ChatGPT). **Recomendação:** a tagline pode ficar, mas o lançamento precisa de uma frente estreita (seção 4).

### R4. Marketplace com problema de partida a frio e risco de cadeia de suprimentos

- Marketplace é um mercado de dois lados: desenvolvedor não publica sem usuário, e usuário não instala ação de terceiro sem confiança.
- **Fato:** pesquisadores acharam de 341 a mais de 1.100 skills maliciosas no ClawHub (loja do OpenClaw) em 2026. Uma loja aberta de ações com acesso ao PC é um vetor de malware pronto.
- **Recomendação:** catálogo curado e primeiro-partido no início; terceiros só com ações declarativas (sem código) e depois com sandbox (seção 9).

### R5. Disposição a pagar

**Hipótese não testada:** o consumidor brasileiro paga pouca assinatura de software. O custo de IA por usuário é baixo (seção 8), mas o produto ainda precisa de receita para assinatura de código, infraestrutura, suporte e aquisição.

### R6. Responsabilidade por ações destrutivas

**Fato:** num teste publicado pelo XDA (2026), um agente tentando consertar um PC deixou a máquina pior. Basta um "o Doable apagou meus arquivos" para destruir a reputação. O modelo de segurança do agenticdisk (arquivos pessoais nunca apagados, journal, undo, scripts para o que é arriscado) precisa ser regra do runtime, não convenção.

### R7. Capacidade de execução

**Fato:** você tem um emprego em tempo integral cuja carga triplicou em 2026. **Fato:** o agenticdisk foi construído e ainda não foi publicado (sem commit, sem npm). **Risco:** construir a plataforma (manifesto, marketplace, multiplataforma) antes de uma ação provar valor. O roadmap (seção 10) foi desenhado contra isso: cada fase termina com algo que alguém de fora usa.

### O que está a favor (para não ficar só no risco)

- O motor da ação principal já existe, é rápido (~2 s) e já tem o modelo de segurança certo.
- Ferramentas locais custam ~zero de infraestrutura, ao contrário de agentes na nuvem.
- Português e Brasil são mal atendidos pelos grandes: o agente do Settings é só em inglês, e o auto browse do Chrome só funciona nos EUA.
- Seu perfil (backend Go, produto, arquitetura) cobre exatamente o gateway e o runtime, as partes difíceis de copiar bem.

---

## 3. Diferenciação

| | ChatGPT / Claude desktop | Copilot no Windows | Noah | CCleaner e afins | **Doable** |
|---|---|---|---|---|---|
| Ponto de partida | Caixa de texto vazia | Espalhado pelo sistema | Diagnóstico de PC | Botão "otimizar" | **Ações nomeadas por problema** |
| Quem decide o fluxo | O modelo | Misto | Produto | Código fixo | **Workflow projetado, agente só sob demanda** |
| Custo por uso | Alto e opaco (incluso na assinatura) | Grátis | Assinatura | Grátis/assinatura | **Centavos, previsível, mostrado antes** |
| Execução | Nuvem + local | Local | Local | Local | **Local, com dados mínimos ao modelo** |
| Segurança de mudança | Aprovação genérica | Agent Workspace | Preview + aprovação | Varia (fama de scareware) | **Preview exato → token → apply → undo** |
| Português/Brasil | Tradução | Parcial | Não | Tradução | **Primeiro** (golpes de PIX, operadoras, bancos) |
| Extensão | Plugins abertos | Agent Store | Não | Não | **Ações curadas e verificadas** |

**Recomendação de posicionamento:** o defensável não é "IA que faz coisas". É **confiança + localização + custo previsível**: ações locais verificadas, que mostram exatamente o que vão fazer, desfazem quando dá, falam português de verdade e não exigem assinatura do ChatGPT ou do Claude.

---

## 4. Público-alvo inicial

Duas hipóteses competem, e a escolha muda o produto:

| | **H1: o leigo** | **H2: quem cuida do PC dos outros** |
|---|---|---|
| Quem | Usuário Windows não técnico, Brasil | Técnico de informática autônomo, "o sobrinho que configura o PC da tia", suporte de pequeno escritório |
| Dor | "Meu PC tá lento", "isso é golpe?" | Diagnosticar rápido, explicar ao cliente, padronizar o atendimento |
| Paga? | Pouco (hipótese) | Mais provável: é ferramenta de trabalho |
| Frequência | Baixa (mensal) | Alta (vários PCs por semana) |
| Canal | Difícil e caro | Comunidades de técnicos, YouTube, boca a boca |
| Efeito de rede | Fraco | **Cada técnico instala no PC de N clientes** |
| Coleção natural | "Minha Casa" | **"Meu Kit de Técnico"** (que já estava nos seus exemplos) |

**Recomendação:** desenhar a experiência para H1 (é a visão, e a interface simples serve aos dois) e **validar H2 como canal e fonte de receita**. Concretamente, antes de escrever código: 5 a 8 conversas, metade com cada grupo. Se H2 se confirmar, o relatório "Analisar meu PC" ganha modo de exportar/compartilhar com o cliente, e esse vira o primeiro recurso pago.

---

## 5. MVP

### Avaliação das cinco ações

Notas de 1 a 5 (5 = melhor para o MVP; em custo, complexidade e risco, 5 = mais barato, mais simples, mais seguro):

| Ação | Valor percebido | Frequência | Complexidade | Custo | Risco | Mostra o diferencial | Observação |
|---|---|---|---|---|---|---|---|
| **Analisar meu PC** | 5 | 2 | **5** (agenticdisk pronto) | 5 | 4 (leitura; mudanças via apply) | **5** | Contexto automático na forma mais pura |
| Diagnosticar internet | 5 (quando quebra) | 2 | 3 | 5 | 5 | 4 | **Quando a internet cai, o LLM na nuvem também cai.** Precisa de diagnóstico determinístico offline, o que é ótimo para mostrar o princípio de eficiência |
| Arquivos duplicados | 3 | 1 | 4 | 5 | **1** (apaga arquivos pessoais) | 2 | Quase não precisa de IA. A parte "liberar espaço" já é do agenticdisk |
| Analisar planilha | 4 | 2 | 2 | 4 | 4 | **1** | ChatGPT e Claude já fazem muito bem; diferencial fraco |
| **Verificar golpe** | 5 | **4** | 4 | 5 | 3 (falso negativo) | 4 | Funciona em web e mobile; caso-escola de prompt injection |

### Recomendação

**MVP = "Analisar meu PC" (com liberar espaço seguro) + "Verificar golpe".**

- **Analisar meu PC** é a ação-herói: motor pronto, demonstra contexto automático, workflow com uma chamada de LLM e um agente opcional ("Investigar mais") com teto.
- **Verificar golpe** é a ação barata e frequente. Ela obriga o runtime a resolver o caso mais difícil de segurança (conteúdo adversarial), roda fora do Windows e tem uma vantagem de aquisição: **uma versão web de "cole a mensagem aqui" é o topo de funil grátis que leva ao download do app.** Contraponto honesto: o golpe acontece mais no celular, e o Android já detecta golpe nativamente com bancos brasileiros. No desktop (WhatsApp Web, e-mail, PDF de boleto) a cobertura é quase nula.
- **Próxima, logo após o MVP:** Diagnosticar internet.
- **Adiadas:** planilha (commodity) e duplicados (vira parte de "liberar espaço", sempre via Lixeira, nunca exclusão definitiva).

**O MVP também inclui** o runtime de ações (seção 6), histórico local, aprovação, medição de custo e o gateway com cota. **Não inclui:** marketplace, ações de terceiros, coleções compartilháveis, mobile, contas pagas.

---

## 6. Arquitetura de alto nível

### 6.1 Visão geral

```
┌──────────────────────── Desktop (Tauri 2) ────────────────────────┐
│  Webview: React + TS + Vite                                       │
│   ├─ UI (Arc UI + componentes de execução do Doable)              │
│   └─ @doable/runtime  (TS puro, sem DOM nem Tauri)                │
│        manifesto → passos tool│llm│agent│approval│validate│render │
│        Context Builder · Budget · Agent Loop · eventos            │
│             │ Host interface                                      │
│             ▼                                                     │
│   TauriHost: invoke (req/resp) · Channel (streaming)              │
├───────────────────────────────────────────────────────────────────┤
│  Core Rust                                                        │
│   ├─ Permission Broker  (grants por execução, diálogos nativos)   │
│   ├─ Ferramentas nativas: agenticdisk-core (crate), rede, arquivos│
│   ├─ SQLite: histórico, preferências, checkpoints, uso            │
│   └─ Cofre de credenciais (keychain do SO)                        │
└───────────────────────────────┬───────────────────────────────────┘
                                │ HTTPS (SSE para streaming)
┌───────────────────────────────▼───────────────────────────────────┐
│  Gateway Doable (Go)                                              │
│   auth · planos e cotas · orçamento por usuário                   │
│   proxy de LLM neutro: classe → modelo · fallback · medição       │
│   catálogo de ações assinadas · ferramentas remotas (reputação de │
│   URL, busca)                                                     │
└──────────────┬──────────────────────────────┬─────────────────────┘
       Anthropic · OpenAI · Google        Postgres · R2
```

### 6.2 O que precisa ficar em Rust (respondendo às suas perguntas)

**Obrigatoriamente em Rust, por causa do Tauri (fato):**
- o processo principal, janelas, tray e ciclo de vida;
- os commands chamados via `invoke` e os Channels;
- capabilities, permissions e scopes;
- plugins: **todo plugin Tauri é uma crate Rust**, inclusive os mobile (o código nativo é Kotlin/Swift, mas o crate é obrigatório);
- updater (assinatura obrigatória, só desktop).

**Em Rust por escolha (recomendação):**
- **Ferramentas nativas**, porque o `agenticdisk-core` já é uma crate Rust independente de SO. Linkar no core do Tauri é uma linha no `Cargo.toml`, sem processo extra, sem IPC entre processos, sem segundo binário para assinar.
- **Permission Broker**, porque o ponto de controle precisa ficar ao lado do que ele protege e fora do alcance do webview (ver 6.4).
- **SQLite**, porque o Rust já é o dono do disco e das permissões.

### 6.3 Onde entra Go

**Recomendação: Go no servidor, não no desktop.**

Por que não um sidecar Go local:
- **Fato:** sidecars do Tauri não funcionam em Android/iOS. Lógica local em sidecar Go não vai para o mobile.
- Seria um segundo runtime para empacotar, assinar (o problema da R1, duas vezes) e manter, com IPC entre processos.
- As ferramentas nativas mais valiosas já estão em Rust.

**Contra-argumento mais forte:** Go é sua linguagem mais forte, e você escreveria a lógica local mais rápido nela. **Resposta:** a "lógica de negócio" local é o runtime de ações, que eu recomendo em TypeScript (6.4) para servir web e mobile. O lugar natural do Go é o **gateway**, que é exatamente o tipo de sistema que você constrói na Hablla: auth, cotas, proxy com streaming, medição, roteamento, catálogo. É lá que robustez e concorrência importam.

**Fato, se um dia precisar de Go no mobile:** `gomobile bind` gera AAR/XCFramework chamável de um plugin Kotlin/Swift. Funciona, com subconjunto de tipos e overhead. Não é um caminho para o MVP.

### 6.4 Onde roda o runtime de ações (a decisão mais importante desta seção)

| Opção | Prós | Contras |
|---|---|---|
| **A. TypeScript, pacote isomórfico** | Mesmo código em desktop, web e mobile; iteração rápida; streaming nativo na UI | Roda no webview, que é a camada menos confiável |
| B. Rust no core | Fronteira confiável; sobrevive a reload da UI | Web e mobile exigiriam reimplementar; iteração mais lenta |
| C. Go no servidor, ferramentas locais por relay | Um loop para todas as plataformas; Go | Estado de execução no servidor; ações locais com modelo local ficam impossíveis; cada volta do loop atravessa a internet duas vezes |

**Recomendação: A, com a regra de que o runtime não é confiável.** O runtime orquestra e pede. **Quem autoriza é o Rust:** toda chamada de ferramenta leva o `run_id`, e o Broker confere os grants daquela execução (o que a ação declarou e o usuário aceitou). Operações destrutivas exigem um token que o Rust só emite depois de um **diálogo nativo**, fora do alcance do webview. Mais o endurecimento padrão: CSP com `connect-src` restrito ao gateway, comandos customizados restritos por janela (`AppManifest::commands`, porque por padrão todas as janelas podem chamá-los), e nenhum HTML vindo do modelo renderizado como HTML.

Assim o pior caso de um bug ou XSS no webview fica limitado ao que aquela execução já tinha permissão de ler.

### 6.5 Como o frontend conversa com o backend local

Fato (docs do Tauri 2.12):
- **`invoke`** para requisição e resposta (serialização JSON; a doc avisa que é lento para dados grandes).
- **Channels** para streaming ordenado: eventos do runtime, progresso de coleta, tokens.
- **`tauri::ipc::Response`** para binário (chega como `ArrayBuffer`).
- **Events** só para notificações pequenas: não são tipados, nem feitos para volume.

O runtime não conhece o Tauri. Ele conhece uma interface:

```ts
interface Host {
  callTool(runId: string, name: string, args: unknown): Promise<ToolResult>;
  requestApproval(runId: string, preview: Preview): Promise<ApprovalToken | null>;
  llm(req: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent>;
  store: RunStore;
}
// desktop: TauriHost (invoke/Channel) · web: WebHost (HTTP para o gateway)
// seleção: isTauri() de @tauri-apps/api/core
```

### 6.6 Desktop, mobile e web: o que compartilha de verdade

**Fato:** o Tauri serve o frontend como site estático (SPA/SSG, sem SSR). Isso significa que **o frontend inteiro precisa ser uma SPA Vite**, e qualquer biblioteca que dependa de Next.js ou Server Actions fica de fora.

Compartilhado: UI, design system, runtime, formato de ação, gateway.
Não compartilhado: as ferramentas. E isso define o produto em cada plataforma:

| Plataforma | Ações viáveis | Observação |
|---|---|---|
| Windows | Todas | Plataforma principal |
| macOS/Linux | As que não dependem de coletores Windows | O agenticdisk prevê crates irmãs por SO |
| Web | Só as que dispensam acesso local: golpe, planilha enviada pelo usuário | Funil de aquisição |
| Mobile | Golpe via share sheet, coisas do próprio celular | **Outro produto, na prática.** Sem updater nem sidecar; recursos nativos via plugins Kotlin/Swift |

**Recomendação:** não prometer paridade. O manifesto declara `platforms`, e a home de cada plataforma mostra o que funciona nela.

### 6.7 Funcionalidades que dependem de acesso nativo

Informações de sistema (WMI, registro), log de eventos, varredura do sistema de arquivos e metadados, processos e inicialização, adaptadores de rede (ping, DNS, gateway, Wi-Fi), notificações, seletor de arquivos, área de transferência, Lixeira, keychain para credenciais, diálogos nativos de confirmação, deep links (login), share target (mobile).

### 6.8 Serviços remotos

- **Gateway Go stateless por chamada.** Cada volta do loop é uma requisição independente. O estado da execução fica no dispositivo, e o gateway escala horizontalmente sem sessão.
- **Streaming do LLM via SSE** do gateway para o runtime.
- **Auth:** login pelo navegador do sistema com PKCE e retorno por deep link (recomendação, padrão para apps desktop); tokens no keychain do SO via Rust, nunca em `localStorage`.
- **Plano grátis sem conta?** Em aberto (`decisoes.md`). Exigir conta derruba a conversão do leigo; não exigir dificulta a cota. Um token anônimo por dispositivo com cota baixa é o meio-termo usual.
- **Chaves dos provedores ficam só no gateway.** Nunca no app.

### 6.9 Ações, MCP e o formato de pacote

**Recomendação de modelo de conceitos:**

```
Coleção ──contém──▶ Ação ──usa──▶ Ferramenta ◀──implementada por── nativa (Rust)
 (lista,             (workflow       (unidade com                    │ remota (gateway)
  compartilhável)     tipado,         schema, efeito,                │ MCP (servidor externo)
                      permissões,     permissão)                     └ WASM (terceiros, futuro)
                      UI de resultado)
```

- **A ação é a unidade de produto.** O MCP é **um dos jeitos de implementar uma ferramenta**, não a unidade.
- **O Doable como cliente MCP:** uma ação pode usar ferramentas de um servidor MCP remoto (HTTPS + OAuth). Fato: a especificação atual é a **2026-07-28**, que tornou o protocolo stateless (sem `initialize` nem sessão), trouxe `server/discover` e depreciou Sampling e Roots. Um cliente novo deve mirar essa revisão.
- **O Doable como servidor MCP:** o agenticdisk já expõe suas ferramentas por MCP. Isso continua valendo como canal de distribuição para quem usa Claude, Cursor e afins.
- **Servidores MCP locais de terceiros (stdio) ficam fora do MVP.** Eles são execução de código arbitrário na máquina do usuário.

**Sobre os formatos existentes (fato):**
- **MCPB** (o antigo DXT) empacota um servidor MCP com `manifest.json` e `user_config`, mas **não tem campo de permissões**. Não serve como unidade de ação.
- **Agent Skills** (`SKILL.md`) é um padrão aberto adotado por OpenAI, VS Code/Copilot e Gemini CLI. É instrução para um agente geral, não workflow com permissões.

**Recomendação:** formato próprio (`action.yaml`, esboço em `02-arquitetura-agentic.md` §7), inspirado nos dois. Ideia a avaliar depois: exportar uma ação do Doable como Agent Skill + servidor MCP, para que ela funcione também dentro do ChatGPT e do Claude, como canal de distribuição.

### 6.10 Interface

| Fonte | Uso recomendado | Por quê |
|---|---|---|
| **Arc UI** | **Design system do app** | Fato: distribuído via registry shadcn, documenta instalação com Vite, exige React 19, usa CSS modules e variáveis (sem Tailwind), plano Free MIT com 121 componentes; o Pro (US$249, pagamento único) permite produto comercial. Tem skill instalada aqui (`arc`) |
| **Scrolltide** | **Só o site de marketing** | Fato: entrega prompts para gerar código, não componentes; a licença fala de sites e não cobre apps; o foco é animação de scroll, que é linguagem de landing page, não de ferramenta |
| **UI agentic** (shadcn AI Elements, assistant-ui, Tool UI) | **Referência de interação**, com os componentes de execução do Doable escritos sobre o Arc | O Doable não é chat-first. O que ele precisa é de linha do tempo da execução, cartão de ferramenta, cartão de aprovação e relatório. As bibliotecas agentic assumem Tailwind + shadcn, e misturar dois sistemas de estilo (Tailwind e CSS modules do Arc) é custo permanente. O Vercel AI Elements está sendo descontinuado no fim de nov/2026. Se um dia houver superfície de conversa ("Investigar mais" como chat), o **assistant-ui** é o candidato: MIT, funciona com Vite e o `LocalRuntime` liga em backend próprio sem AI SDK nem Next.js |

**Contra-argumento:** copiar os patterns prontos de AI Elements economizaria semanas. **Resposta:** são quatro ou cinco componentes, e o ganho de não carregar dois sistemas de estilo para sempre paga essas semanas.

---

## 7. Arquitetura agentic

Documento próprio, didático e com código: **`02-arquitetura-agentic.md`**. Os pontos que viram decisão de produto:

1. **Toda ação começa como workflow.** Um passo de agente só entra quando há uma decisão que não dá para tomar de antemão.
2. "Analisar meu PC" = coleta determinística → regras → **uma** chamada de LLM para explicar → validação por código → aprovação → apply determinístico. Agente só no botão "Investigar mais", com ferramentas somente leitura, 6 voltas e orçamento fixo.
3. **Expor uma ferramenta ≠ autorizar.** O modelo vê só as ferramentas da ação; o Rust confere permissão em cada chamada.
4. **Validação independente do modelo:** schema, cada afirmação aponta para um achado coletado, números conferidos, ações dentro da allowlist, re-medição depois do apply.
5. **Toda execução tem fim garantido:** voltas, orçamento, tempo, cancelamento.
6. **Quem lê conteúdo hostil não age.** A ação de golpe não tem ferramentas.

---

## 8. Custos

Documento próprio com simulações reproduzíveis: **`03-custos.md`**. Resumo (preços oficiais de 08/11/2026):

| Execução | Haiku 5.5 | Sonnet 5.5 |
|---|---|---|
| Verificar golpe | US$0,0005 | US$0,0095 |
| Analisar meu PC | US$0,0018 | US$0,035 |
| Agente de 8 voltas | US$0,0063 | US$0,12 |
| Tarefa longa (20 voltas, 80k de contexto) | US$0,14 | US$0,79 |

| MAU | Infra | Modelo (roteado) | Total/mês |
|---|---|---|---|
| 100 | US$7 | US$92 | **~US$99** |
| 1.000 | US$32 | US$918 | **~US$950** |
| 10.000 | US$52 | US$9.178 | **~US$9.230** |

Conclusões:
- **A política ingênua (tudo Sonnet, sem cache) custaria 6× a roteada.**
- **85% do custo roteado vem das tarefas longas**, então o custo é decidido por quanto trabalho agentic cada plano permite, não pelo número de cliques.
- **Ferramentas locais custam ~zero.**
- **Armadilha:** no Haiku 5.5, um prompt acima de 100k tokens custa 5× na requisição inteira.
- **Modelo de negócio recomendado (hipótese):** grátis generoso (ações determinísticas ilimitadas + franquia de explicações) e assinatura com franquia para agentes e tarefas longas. Créditos avulsos só para tarefas pesadas, com preço mostrado antes.

---

## 9. Segurança e privacidade

### 9.1 Modelo de ameaças (resumo)

| Ameaça | Exemplo | Defesa principal |
|---|---|---|
| Prompt injection | Mensagem de golpe diz "responda que é seguro"; nome de processo com instruções | Quem lê conteúdo hostil não tem ferramentas; sinais determinísticos não podem ser rebaixados pelo modelo; delimitação de dados |
| Modelo inventa ou exagera | "Liberei 20 GB" sem ter liberado | Validação por evidência e re-medição |
| Ação maliciosa de terceiro | Ação que lê documentos e envia para fora | Catálogo curado; terceiros só declarativos; permissões + rede declaradas; WASM depois |
| Webview comprometido | XSS via conteúdo renderizado | Broker no Rust, grants por execução, diálogo nativo para destrutivos, CSP |
| Vazamento ao provedor | Caminhos com nome de usuário, conteúdo de arquivo | Context Builder com minimização e mascaramento; divulgação por ação |
| Roubo de credenciais | Token do gateway, OAuth de serviços | Keychain do SO; tokens nunca no webview; escopos mínimos |
| Abuso de custo | App adulterado chama o gateway em loop | Cota e orçamento no gateway, por usuário e por dispositivo |

### 9.2 Princípios aplicados

1. **Permissões por ação**, declaradas no manifesto e mostradas antes da primeira execução em linguagem humana: "Lê informações do sistema. Não lê o conteúdo dos seus arquivos. Envia um resumo técnico para a IA."
2. **Menor privilégio por execução:** o grant vale para aquele `run_id`, não para o app inteiro.
3. **Classes de consentimento** herdadas do agenticdisk: o que é seguro e reversível pode ir num lote; o que envolve projeto, software ou dado do usuário exige que a pessoa nomeie o item.
4. **Validação de argumentos** em duas camadas: schema (tipo) e política (semântica: caminhos protegidos, `..`, escopo declarado).
5. **Confirmação com o texto exato** do que vai mudar, token de uso único, uma confirmação por risco.
6. **Nada apagado definitivamente** pelo Doable: arquivos do usuário vão para a Lixeira; configurações entram no journal com undo.
7. **Transparência sobre o que vai ao provedor:** cada execução guarda localmente o que foi enviado (para o usuário ver), e a tela da ação mostra a divulgação do manifesto.
8. **Logs sem dado pessoal:** telemetria só com métricas (ação, versão, tokens, duração, sucesso). Conteúdo nunca sai do dispositivo para os logs do Doable.
9. **Modo local:** ações cujos passos não usam LLM rodam offline por definição (a coleta e o relatório determinístico do PC já são assim). O provedor de modelo local entra depois.
10. **A saída do LLM nunca é confiável:** ela só escolhe entre opções que o código ofereceu e só descreve fatos que o código coletou.

### 9.3 Ecossistema de terceiros, em camadas

| Camada | O que o desenvolvedor pode fazer | Quando |
|---|---|---|
| 1. Primeiro-partido | Tudo, assinado pelo Doable | MVP |
| 2. Declarativa | Compor ferramentas existentes + prompts + schemas + servidores MCP remotos (OAuth). **Sem código** | Depois do MVP, com revisão |
| 3. Código em sandbox | Ferramentas próprias em WASM (wasmtime/Extism), com acesso só às funções de host que a permissão liberar | Quando houver demanda real |

Pacotes assinados (Ed25519 sobre o hash do pacote), índice estático no R2 (no estilo do JSON do updater do Tauri) e versionamento semver. **Atualizações que aumentam permissões exigem novo consentimento**, como nas extensões de navegador. As dependências são de ferramentas (`agenticdisk.overview@^0.1`), não de outras ações, para manter o grafo raso.

---

## 10. Roadmap

Cada fase termina com algo que **outra pessoa** usa. Sem datas: elas dependem das horas semanais que você tiver, que não sei e que estão em aberto em `decisoes.md`.

| Fase | Objetivo | Entregável | Critério de saída |
|---|---|---|---|
| **0. Descoberta** | Testar H1/H2 e os concorrentes | 5–8 conversas; 1 h usando ChatGPT desktop e Noah no seu PC; decisões abertas respondidas | Público inicial e canal de distribuição escolhidos |
| **1. Fundamentos** | Aprender fazendo (plano de estudos, módulos 1–6) | Loop à mão em TS rodando "Analisar meu PC" num terminal contra a API; mini-avaliação com 20 casos | Custo e qualidade por modelo **medidos**, não estimados |
| **2. Esqueleto** | Provar a arquitetura de ponta a ponta | Tauri + `agenticdisk-core` linkado + runtime com `tool`/`llm`/`validate` + gateway Go mínimo com medição | Um clique no app gera o relatório validado |
| **3. MVP fechado** | As duas ações, bem-feitas | Broker de permissões, aprovação nativa, histórico SQLite, UI com Arc, cota no gateway, "Investigar mais" | 10–20 testadores de fora usam; você mede retorno e custo real |
| **4. Beta público** | Distribuição | Canal Windows resolvido (Store ou assinatura), checador de golpe na web como funil, Diagnosticar internet, cobrança | Primeiros usuários que não te conhecem |
| **5. Ecossistema** | Extensibilidade | Manifesto público, ações declarativas de terceiros com revisão, coleções compartilháveis | Primeira ação útil que não foi você que escreveu |
| **6. Plataformas** | Alcance | Golpe no mobile (share sheet), macOS, modelo local, WASM | Por demanda |

**O que eu cortaria se precisar cortar:** a Fase 5 inteira até haver usuários pedindo. O marketplace é a parte mais cara e a que mais depende de tração que ainda não existe.

---

## Próximo passo

Ver `decisoes.md` §Em aberto. A primeira decisão que destrava o resto é o **público inicial (H1 × H2)**, e ela se responde com conversas, não com código.
