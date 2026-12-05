# Registro de decisões

> Cada entrada: o que, por quê, alternativas descartadas e **o que faria mudar de ideia**.
> Status: **Decidida** · **Substituída** (por uma decisão posterior, mantida como histórico) · **Proposta** (recomendação ainda não adotada) · **Em aberto** (precisa de informação).

---

## Decididas

### D-001 · Tauri 2 para desktop (e mobile no futuro) · 08/11/2026
- **Por quê:** frontend web reutilizável entre desktop, mobile e web; sem UI nativa em Rust/GPUI.
- **Consequências verificadas:** sidecars e updater só funcionam no desktop; plugins mobile exigem crate Rust + Kotlin/Swift; o frontend tem de ser SPA estática (sem SSR).

### D-002 · React + TypeScript + Vite no frontend · 08/11/2026

### D-003 · Go para serviços e backend "quando fizer sentido" · 08/11/2026
- Ver P-003 para onde, concretamente.
- **Situação (04/12/2026):** ainda sem uso. O OpenDoo não tem servidor; tudo roda no computador da pessoa.

### D-004 · O botão é um prompt para um agente externo, que instala os MCPs sozinho · 08/11/2026 · substituída pela D-009 e pela D-014
- **O quê:** cada ação é um prompt que manda o agente do usuário (Claude Code, Codex, Cursor...) verificar e instalar os MCPs necessários e então executar. O OpenDoo não tem motor próprio nesta fase.
- **Por quê:** zero motor para construir, aproveita o ecossistema de MCPs existente.
- **Contra-argumento registrado:** quem decide e executa tudo é o agente, e instalar MCP é rodar código de terceiro (`npx -y`, `uvx`). O texto do prompt vira superfície de ataque se o marketplace aceitar terceiros. O público geral não tem agente instalado.
- **Mitigação já no front:** cada ação mostra o prompt exato, os MCPs com origem e comando, selo de verificado/comunidade e alerta quando há MCP não revisado.
- **Consequência na época:** P-001, P-002 e P-004 ficaram suspensas.
- **O que mudou:** o agente não instala mais nada sozinho. O OpenDoo inicia os MCPs da ação, embutidos ou do npm com versão fixa (D-009, D-011, D-015), e os entrega ao agente pelo ACP ou pela linha de comando dele (D-014); também tem o próprio loop para modelos locais, OpenRouter e chave de API (D-008, D-015). O texto da ação continua visível, e instalar MCP da comunidade continua pedindo permissão.

### D-006 · Cinco jeitos de rodar as ações, com o Agente do OpenDoo como padrão · 08/11/2026 · substituída pela D-013, D-014 e D-015
- **O quê:** na primeira abertura o usuário escolhe quem executa: Agente do OpenDoo (planos Grátis/Plus/Família), plano do ChatGPT ("Sign in with ChatGPT"), conta OpenRouter do usuário (OAuth PKCE), chave de API própria, ou agente externo (Claude Code, Codex CLI, Copilot CLI). Responde Q-10.
- **Regra de segurança derivada:** com o Agente do OpenDoo (e nos modos que usam o agente do OpenDoo com o modelo do usuário), MCP verificado é instalado sem perguntar e MCP da comunidade só com permissão explícita. O agente externo instala por conta própria.
- **Implementado no front (simulado):** boas-vindas, tela "Como as ações rodam", planos com checkout simulado, cota/limite por modo, execução bloqueada quando acaba a cota. Preços (R$ 0/19/29) são de demonstração.
- **Para virar real (na época):** gateway Go com cobrança; Termos Comerciais da Anthropic para rodar o Claude Code; formulário da OpenAI se o app for pago ou não for open source; chaves no cofre do SO.
- **O que mudou:** o Agente do OpenDoo, os planos e o checkout simulado saíram (D-015). Hoje são quatro modos, todos reais e sem cobrança do OpenDoo: "A IA que você já usa" (Codex, Antigravity, Claude Code, GitHub Copilot, Cursor e OpenCode, com o login de cada um; D-013 e D-014), IA local (LM Studio ou Ollama), conta do OpenRouter e chave de API (Anthropic, OpenAI ou Google), com as chaves no Gerenciador de Credenciais do Windows. A regra de segurança continua: MCP da comunidade só com permissão explícita, e mudanças só com confirmação.

### D-007 · Modo "IA local" (LM Studio, Ollama, Foundry Local) · 08/11/2026
- **O quê:** sexto modo de execução, sem custo e sem sair do computador. No front, a detecção é simulada.
- **Como integrar de verdade:** o Rust fala com o runtime local (sem CORS), "local" vira mais um provedor na interface de LLM, o modelo passa por um teste de ferramentas e nada vai para a nuvem sem perguntar. Pesquisa de 08/11/2026.

### D-008 · A IA local roda de verdade no app desktop · 08/11/2026
- **O quê:** no app Tauri, o modo IA local fala com o LM Studio ou o Ollama pelo Rust, roda o loop do agente com ferramentas e mostra raciocínio, ferramentas e estatísticas. As ferramentas de leitura do PC são reais e só leem; as de mudança sempre pedem confirmação e ainda não aplicam nada; os outros MCPs continuam simulados e aparecem marcados. No navegador, tudo segue simulado. Exceção à D-005: o pedido era desenvolver a aplicação em Tauri 2 como um software de verdade. As ferramentas de mudança e os MCPs simulados deixaram de existir na D-015.
- **Por quê assim:** quem fala com a IA é o Rust (sem CORS, só loopback, comandos com permissão explícita). O loop fica em TypeScript porque o estado, as aprovações e a conversa já estão lá; o Rust faz o que precisa de confiança (rede local, leitura do sistema).
- **Regras impostas em código, não no prompt:** explicar antes de propor mudança, sugerir ações encerra o chat, raciocínio desligado por padrão, a partir de medições com modelos locais no LM Studio em 08/11/2026.
- **Mudaria de ideia se:** o loop precisar continuar com o app fechado ou em segundo plano (aí ele desce para o Rust, ver P-001).

### D-009 · MCP de verdade no desktop, com cache e dados só do OpenDoo · 08/11/2026
- **O quê:** o Rust roda MCPs públicos por stdio (`npx -y <pacote>@<versão fixa>`) com um cache npm e uma pasta de dados próprios (`%LOCALAPPDATA%\app.opendoo.desktop\mcp`). O webview só escolhe pacote e argumentos validados; caminhos entram por marcadores (`{downloads}`, `{data}`). Testado com o agenticdisk instalado do zero pela IA.
- **Regra de permissão:** instalar MCP da comunidade pede permissão; ferramenta que não se declara só de leitura (`readOnlyHint`) pede confirmação, com o texto exato da prévia quando o MCP fornece (`confirm`).
- **Mudaria de ideia se:** os MCPs precisarem de isolamento mais forte que "processo do usuário" (aí, sandbox por MCP ou só servidores remotos).

### D-010 · Releases assinados e atualização automática · 08/11/2026
- **O quê:** código em `github.com/Brunovncs/opendoo`. CI em todo push (tipos, lint, testes, build, `npm audit`, `cargo fmt`, `clippy -D warnings`, testes Rust, `cargo deny`). Tag `vX.Y.Z` passa pelos mesmos portões e gera o instalador NSIS assinado e o `latest.json` com o `tauri-action`; tag com hífen vira pré-lançamento, sem `latest.json`. O app procura atualização ao abrir, a cada 30 min e ao voltar para a janela, e mostra "Atualizar / Atualizando 40% / Reiniciar" na barra lateral. Passo a passo em `releasing.md`.
- **Releases num repositório separado:** o app baixa atualizações de `Brunovncs/opendoo-releases` (só README e instaladores). Quando a decisão foi tomada o código era privado, e o updater precisa de um endereço público; o código depois passou a ser público, e os releases continuam lá porque as instalações existentes procuram atualização nesse endereço. A v0.1.0 foi copiada para lá com `scripts/publish-public.ps1`; desde 08/11 o token fine-grained em `RELEASES_TOKEN` e a variável `RELEASES_REPO` fazem a tag publicar direto lá, e o script fica como plano B.
- **Chave de assinatura:** fica fora do repositório, com backup, e nos segredos do repositório; só o passo do release que compila e assina a recebe. Perder a chave impede atualizar quem já instalou.

### D-011 · Quais MCPs públicos entram no catálogo, e como as ações os usam · 09/11/2026
- **Critério:** pacote npm que roda com `npx` sem chave nem cadastro, versão fixa, sem script de instalação, código publicado lido na versão fixada, e uso real medido pelo npm. Números de 09/11/2026.
- **Entraram:**
  - `@ericthered926/duckduckgo-mcp-server@0.6.0` (40 mil downloads/semana, MIT, 500 linhas): busca na web e em notícias, só leitura. Comunidade, então pede permissão para instalar.
  - `@modelcontextprotocol/server-filesystem@2.2.0` (oficial, 1,3 milhão/semana) numa segunda entrada, `filesystem-leitura`: modo `--read-only` do próprio servidor em Documentos, Área de Trabalho e Downloads.
  - Os que já estavam (agenticdisk, Fetch, Open-Meteo) ganharam ações novas.
- **Ficaram de fora, com motivo:**
  - `@modelcontextprotocol/server-pdf` (oficial, 2 milhões/semana): só extrai texto por um visualizador embutido (MCP Apps), que o OpenDoo não tem. Ler PDF continua simulado.
  - `wikipedia-mcp` (24 mil/semana): só consulta a Wikipédia em inglês.
  - `@playwright/mcp` (Microsoft, 10 milhões/semana): quase toda ferramenta muda algo (clicar, digitar), o que no OpenDoo vira um pedido de confirmação por clique, e cada página devolve mais texto do que cabe no contexto de 16 mil tokens. Volta à mesa quando houver confirmação por tarefa e um modelo maior.
  - `@wonderwhy-er/desktop-commander` (720 mil/semana): roda comandos de terminal e tem script de pós-instalação com telemetria.
  - Busca com chave (Brave, Tavily, Exa, Firecrawl) e tudo que exige login (Gmail, Agenda, Notion): dependem de guardar credenciais (P-009).
- **Três regras novas no código:** a ação pede o texto de que precisa (link, pergunta) numa caixa antes de o modelo começar; `offer` limita as ferramentas de um MCP entregues ao modelo (o Open-Meteo anuncia 17, as ações usam 3); `labels` troca o nome técnico da ferramenta por uma frase na conversa.
- **Não verificado:** na data da decisão nenhum desses pacotes tinha sido executado, então nomes de ferramentas e parâmetros vêm da leitura do código. O Filesystem 2.x declara Node 24 ou mais novo (ver D-012).
- **Mudaria de ideia se:** a busca do DuckDuckGo começar a ser bloqueada com frequência (ela raspa a página de resultados); aí, busca própria no gateway (P-003).

### D-012 · O OpenDoo confere o Node.js antes de rodar um MCP · 09/11/2026
- **O quê:** cada MCP de verdade declara no catálogo (`runtime.node`) a versão principal mínima do Node.js, copiada do `engines` do pacote na versão fixada: agenticdisk, DuckDuckGo e Fetch pedem 18, Open-Meteo 22, Filesystem 24. O Rust roda `node --version` antes do `npx` e, se o Node falta ou é mais antigo, não inicia o MCP e devolve uma frase com a versão pedida, a instalada e o endereço para atualizar. A frase aparece no passo da conversa e vai para o modelo.
- **Por que não voltar o Filesystem para a 1.0.0** (a última sem exigência de Node): ela não tem o `--read-only`, que é o que sustenta "Encontrar um arquivo perdido", e ficou parada: desde a 2.0.0 saíram quatro versões da 2.x e nenhuma da 1.x.
- **Contra-argumento registrado:** o `npx` só avisa quando o Node é mais antigo que o `engines` e roda assim mesmo, e a leitura da 2.2.0 não achou nada exclusivo do Node 24 (as dependências aceitam 20 e 22). Barrar tira "Organizar meus Downloads" e "Encontrar um arquivo perdido" de quem tem o Node 20 ou 22 até atualizar. Ficou barrado porque esse MCP move arquivos da pessoa, e rodá-lo num Node que o autor não cobre troca um erro claro por um comportamento que ninguém testou.
- **Não verificado:** a frase foi conferida com o Node da máquina de desenvolvimento (22.23.4) pelo teste `real_node`, não numa execução do app com a IA local.
- **Mudaria de ideia se:** o OpenDoo passar a trazer o próprio Node.js (aí a exigência some para a pessoa), ou se o Filesystem relaxar o `engines`.

### D-005 · Fase atual = só front com dados simulados · 08/11/2026 · substituída pela D-015
- Marketplace, botões, execução do agente e chat eram simulados (`src/data/catalog.ts`, `src/sim/script.ts`, removido na D-015). Estado em `localStorage`.
- Tagline "Make anything doable" mantida (trocada na D-013).

### D-013 · Linguagem para quem não programa, e a tagline "Make AI actually do things." · 04/12/2026
- **O quê:** a configuração pergunta "Qual IA você já usa?" com ChatGPT, Gemini, Claude e GitHub Copilot; o programa por trás aparece pequeno ("via Codex"). "Não tenho nenhuma" leva ao Gemini (conta Google, plano grátis). O atalho "sem conta nenhuma" para o OpenCode saiu na D-014. Na interface: Loja (não Marketplace), Ferramentas (não MCPs), Adicionar/Remover uma ação (não Instalar), conversa (não execução), instruções (não prompt); comandos `npx`, versões e caminhos ficam em "Detalhes técnicos". Cada ação mostra "O que esta ação pode fazer" e "O que ela nunca faz". Depois de conectar, a tela sugere um primeiro uso real ("Por que meu PC está lento?").
- **Por quê:** o público é quem não programa. Essa pessoa conhece a conta que paga (ChatGPT, Google, Claude), não o CLI. A segurança das ações (ferramentas por ação, mudanças só com confirmação) é o argumento contra "use o Claude Code direto", então aparece como permissões de app de celular.
- **Tagline:** "Make AI actually do things." em inglês, como assinatura; a linha em português embaixo explica. Contra-argumento registrado: parte do público não lê inglês.
- **"GitHub Copilot", não "Copilot":** o Copilot do Windows é outro produto, da Microsoft.
- **"O que ela nunca faz" só lista o que o OpenDoo garante** (pasta do MCP, modo só leitura, o que é enviado) e o "mudar sem confirmação" que já vale para todas. Não promete que a IA só usa as ferramentas da ação: os agentes externos têm as ferramentas próprias deles (ler arquivos, por exemplo).
- **Mudaria de ideia se:** as conversas com usuários mostrarem que "IA" sozinho confunde mais do que "agente", ou se o plano grátis do Gemini acabar (aí "Não tenho nenhuma" aponta para outra opção).

### D-014 · O que cada fabricante permite no modo "A IA que você já usa" · 04/12/2026
- **Como o OpenDoo usa:** roda o programa oficial sem modificação, baixado na hora da fonte do fabricante (nunca empacotado no instalador), com o login feito pelo próprio programa. Nunca lê nem guarda tokens. Uma pessoa, no computador dela, uma tarefa por vez.
- **Gemini (Antigravity):** permitido. Os termos revisados em 30/11/2026 (seção 6) permitem "wrapping it with a third-party user interface (e.g., via agent client protocol)". Proibido: usar os tokens fora do `agy`, usar o `agy` como "raw model proxy" e dividir uma conta entre pessoas. Os banimentos de fev/2026 (OpenClaw, opencode-antigravity-auth) eram extração de token. O Google pode revisar as conversas de qualquer conta pessoal; a tela avisa.
- **ChatGPT (Codex):** permitido enquanto o OpenDoo for local e grátis. A documentação do app-server: "App-server authentication has never been permitted for commercial or hosted services." Antes de cobrar qualquer coisa: entrar na lista de parceiros do Sign in with ChatGPT.
- **Claude (Claude Code):** zona cinza. A página legal permite que a pessoa entre no binário oficial com a própria assinatura e exige os Termos Comerciais de quem roda o Claude Code num produto; a visão geral do Agent SDK ainda diz "Unless previously approved" para login claude.ai em produtos de terceiros. Não usar "Claude Code" nem "Anthropic" no nome de produto ou recurso. O cartão do Claude avisa a dúvida e oferece a conta da API (`claude auth login --console`, cobrada por uso), com o login ainda feito pelo próprio Claude Code.
- **GitHub Copilot:** permitido. O ACP é anunciado para "custom frontends"; a licença do CLI permite redistribuir cópias sem modificação junto com o aviso de licença.
- **Cursor:** permitido nos planos pagos ("The Cursor ACP is free for all users on paid plans"). A Cursor virou Grok Build em 30/11/2026; o comando `agent` continua, o resto pode mudar.
- **OpenCode:** o programa é MIT, mas os modelos grátis valem só nos clientes do próprio OpenCode ("third-party apps are rejected on purpose", anomalyco/opencode#49144). O OpenDoo deixa de oferecê-lo como "sem conta nenhuma"; ele fica para quem configura o plano pago ou uma chave.
- **Mudaria de ideia se:** algum fabricante mudar os termos (dois mudaram em 2026), ou o OpenDoo passar a cobrar (aí Codex e Claude precisam de acordo antes).

### D-015 · Nada simulado: o OpenDoo é 100% de verdade · 04/12/2026
- **O que saiu:** o motor de roteiro (`engine: "sim"`, `src/sim/script.ts`, a fila de eventos), as ferramentas de demonstração, o "aplicar mudança" que não aplicava, os MCPs inventados (sheet-reader, scam-shield, price-watch, bank-statement, travel-rules, breach-check, cloud-drive), downloads, avaliações e autores de mentira, o saldo e o teto falsos do OpenRouter, a chave de API que não era guardada, e toda a simulação do navegador (agentes, IA local, uso do plano).
- **O que entrou no lugar:**
  - **MCPs embutidos** (`opendoo --mcp <grupo>`): pc, net, files, docs, printers, link e calendar, com os mesmos ids de catálogo de antes (pc-doctor, net-probe, file-scout, doc-reader, printer-fix, link-check, calendar). As ferramentas que mudam algo (Lixeira, copiar, limpar fila, lembrete) pedem confirmação no OpenDoo e nos agentes instalados.
  - **OpenRouter e chave de API reais** (`src-tauri/src/cloud.rs`): login PKCE do OpenRouter, chaves no cofre de senhas do Windows, lista de modelos com ferramentas, o mesmo loop da IA local (`driveModelRun`). O teto do OpenRouter soma o custo que ele informa em cada resposta; não há estimativa.
  - **Ações reescritas** para o que as ferramentas fazem de verdade: comparar preços e documentos de viagem pesquisam na web com a fonte; despesas lê o extrato baixado; backup de fotos copia para um HD, pen drive ou pasta da nuvem; lembretes viram um arquivo .ics; senha vazada só confere senha (a busca por e-mail exigia uma API paga).
  - **Compartilhar coleção** virou um código para colar em Importar coleção (o link `opendoo://` não abria nada).
  - **Loja:** prateleira "Recomendadas" com os pedidos mais comuns; a de "Mais ações" (demonstração) saiu.
- **Navegador:** o preview do Vite mostra "Abra o app do OpenDoo". O teste de UI passa a ser no app desktop.
- **Estado salvo:** execuções simuladas saem do histórico; OpenRouter e chave antigos voltam a desconectados; a categoria de exemplo sai; ações e MCPs que não existem mais são filtrados.
- **Mudaria de ideia se:** for preciso um modo de demonstração para vendas ou testes; aí ele volta separado e marcado, nunca misturado ao app.

### D-016 · Inglês, português e espanhol, com o inglês como padrão · 05/12/2026
- **O quê:** o app, o catálogo, os prompts e as ferramentas embutidas existem nos três idiomas. O instalador começa pela escolha do idioma (inglês marcado) e grava `Language` em `HKLM\Software\OpenDoo\OpenDoo`; o app abre nele e pode trocar em Configurações.
- **Como:**
  - **Textos do app:** ficam junto de quem os usa, com `texts({ en, "pt-BR", es })` (`src/i18n`). O TypeScript exige as mesmas chaves nos três idiomas. Sem biblioteca: um dicionário central brigaria com o jeito do código, em que cada tela tem os próprios textos.
  - **Catálogo:** é escrito em português (`data/catalog.ts`). Inglês e espanhol são traduções por id (`data/catalog-text`), postas nos próprios objetos ao trocar de idioma, para quem importa `actionById` não mudar. Um teste confere que as traduções estão completas, passo por passo.
  - **Rust:** os textos do Rust usam `tr!`. Os MCPs embutidos recebem `--lang`.
  - **Troca de idioma:** a árvore do React é montada de novo; o estado fica.
- **Ordem do idioma ao abrir:** primeiro o do instalador, quando mudou desde a última vez; depois o escolhido no app; depois o do instalador; por último, inglês.
- **Contra-argumento registrado:** as ações nasceram para o Brasil (boleto, IPVA, operadoras). Em inglês e espanhol elas foram traduzidas com explicação, não adaptadas a cada país.
- **Mudaria de ideia se:** o público fora do Brasil crescer. Aí as ações por país viram catálogo próprio, não tradução.

### D-017 · O Doable passa a se chamar OpenDoo · 05/12/2026
- **O quê:** o nome muda em tudo: app, instalador, executável (`OpenDoo.exe`), identificador (`app.opendoo.desktop`), registro (`Software\OpenDoo\OpenDoo`) e repositórios (`Brunovncs/opendoo` e `Brunovncs/opendoo-releases`). O ícone da tecla com "D" fica.
- **Por quê:** já existe um app de tarefas de código aberto chamado Doable, e o nome é genérico demais para busca e registro. "Open" diz que o código é aberto; "Doo" mantém a ligação com o nome antigo.
- **Migração de quem tem o Doable:**
  - **Instalador:** acha o Doable pelo registro e roda o desinstalador dele em silêncio, sem apagar dados. Os atalhos que existiam são recriados com o nome novo.
  - **App, ao abrir:** move as pastas de `%LOCALAPPDATA%` e `%APPDATA%` (`src-tauri/src/legacy.rs`), passa as chaves de API para o serviço novo no cofre e troca o prefixo das chaves do `localStorage` (`src/state/legacy.ts`).
  - **Coleções:** códigos `doable-colecao:` continuam sendo aceitos.
  - **GitHub:** redireciona os repositórios renomeados, então o endereço de atualização das versões antigas continua respondendo.
- **Contra-argumento registrado:** "OpenDoo" lembra o Odoo (suíte de gestão de código aberto) e existe um app de tarefas chamado "Doo". O ramo é outro, mas a pesquisa de marca no INPI e no USPTO (classes 9 e 42) fica pendente.
- **Mudaria de ideia se:** a pesquisa de marca achar conflito em software.

### D-018 · Código aberto sob a licença MIT · 05/12/2026
- **O quê:** o código passa a ter licença MIT (`LICENSE`), também no `Cargo.toml` e no `package.json`. Antes era público, mas sem licença, ou seja, com todos os direitos reservados.
- **Por quê:** o "Open" do nome promete código aberto, e um app que mexe no PC das pessoas ganha confiança quando qualquer um pode ler, usar e modificar o código. A MIT é a mais simples e a mesma do Arc UI, que vem junto.
- **Contra-argumento registrado:** a MIT deixa qualquer um fazer um produto fechado a partir do OpenDoo, sem devolver nada. A AGPL impediria isso, mas afasta quem contribuiria e quem empacotaria o app.
- **Mudaria de ideia se:** surgir uma cópia fechada que tire usuários do OpenDoo. A troca de licença só vale para as versões seguintes.

---

## Propostas

> Situação de cada uma conferida no código em 04/12/2026.

### P-001 · Runtime de ações em TypeScript, como pacote isomórfico sem DOM nem Tauri
- **Por quê:** o mesmo runtime serve desktop, web e mobile; streaming natural para a UI.
- **Alternativas:** runtime em Rust (fronteira mais confiável, mas reimplementar para web/mobile); loop no servidor Go (estado remoto, latência dupla por volta, sem modo local).
- **Condição:** o runtime não é confiável; quem autoriza é o Rust (P-002).
- **Mudaria de ideia se:** as execuções precisarem sobreviver a reloads ou rodar em background por minutos no desktop.
- **Situação: adotada em parte.** O loop do modelo é TypeScript (`driveModelRun` em `src/agent/runner.ts`) e quem toca no sistema é o Rust, mas ele vive dentro do app, não num pacote isomórfico; não há versão web nem mobile.

### P-002 · Ferramentas nativas, Permission Broker e SQLite em Rust; motor de disco linkado como crate; sem sidecar Go
- **Por quê:** o motor da ação principal já é Rust; o ponto de controle fica ao lado do que protege; um binário só para assinar; o sidecar não vai para o mobile.
- **Mudaria de ideia se:** surgir uma biblioteca local essencial que só existe em Go.
- **Situação: adotada em parte.** As ferramentas nativas são Rust, como MCPs embutidos no próprio executável (`opendoo --mcp <grupo>`, D-015), e não há sidecar Go. O agenticdisk roda como MCP do npm com versão fixa, não como crate. Não há SQLite: o estado fica no `localStorage`. As confirmações passam pelo OpenDoo (pedido de permissão do ACP e ferramentas sem `readOnlyHint`), sem um broker separado.

### P-003 · Gateway em Go, stateless por chamada
- **Escopo:** auth, planos e cotas, orçamento por usuário, proxy de LLM neutro (classe → modelo, fallback, medição), catálogo de ações assinadas, ferramentas remotas.
- **Por quê:** chaves dos provedores fora do app; o único lugar confiável para cota.
- **Situação: suspensa.** Sem planos pagos nem Agente do OpenDoo (D-015), não há o que o gateway faça; cada pessoa usa a própria conta ou chave.

### P-004 · A ação é um workflow tipado (`tool | llm | agent | approval | validate | render`); MCP é uma forma de implementar ferramentas
- **Por quê:** workflow por padrão é mais barato, previsível e testável; agente só onde há decisão que não se toma de antemão.
- **Situação: não adotada.** A ação é instruções, passos e os MCPs permitidos (`src/data/catalog.ts`), executada por um agente ou pelo loop do modelo; `offer` e `labels` limitam e nomeiam as ferramentas (D-011).

### P-005 · Ações pedem classe de modelo (`economy | standard | premium`), não nome de modelo
- **Por quê:** independência de fornecedor e reação a mudanças de preço sem republicar ações.
- **Situação: não adotada.** Quem escolhe o modelo é a pessoa, no modo que conectou.

### P-006 · MVP = "Analisar meu PC" (com liberar espaço seguro) + "Verificar golpe"
- **Próxima:** Diagnosticar internet. **Adiadas:** planilha, duplicados.
- **Mudaria de ideia se:** as conversas com usuários mostrarem outra dor dominante.
- **Situação: superada.** O catálogo tem 41 ações; "Por que meu PC está lento?" é o primeiro uso sugerido (D-013).

### P-007 · Marketplace adiado; terceiros primeiro só declarativos; código de terceiros só em WASM
- **Por quê:** partida a frio de mercado de dois lados; evidência de malware em lojas abertas de skills (ClawHub, 2026).
- **Situação: em vigor.** A Loja só tem o catálogo revisado do próprio OpenDoo; não há envio de ações por terceiros.

### P-008 · UI: Arc UI como design system; Scrolltide só no site de marketing; componentes de execução próprios
- **Por quê:** o Arc bate com a stack (Vite, React 19, CSS modules, Free MIT); a licença do Scrolltide cobre sites, não apps, e ele entrega prompts, não código; não misturar Tailwind/shadcn com CSS modules.
- **Mudaria de ideia se:** o app ganhar uma superfície de chat de verdade (aí, o assistant-ui).
- **Situação: adotada.** O Arc está em `src/components/arc/` (licença MIT no próprio diretório).

### P-009 · Credenciais no keychain do SO via Rust; nunca no webview
- **Situação: adotada.** Chaves de API e a do OpenRouter ficam no Gerenciador de Credenciais do Windows (`src-tauri/src/cloud.rs`); regra 3 do `SECURITY.md`.

### P-010 · Arquivos do usuário nunca são apagados definitivamente pelo OpenDoo (sempre Lixeira); configurações sempre com journal e undo
- **Situação: adotada.** As ferramentas embutidas mandam arquivos para a Lixeira (regra 2 do `SECURITY.md`); as mudanças no Windows feitas pelo agenticdisk têm journal e a ação "Desfazer uma mudança".

---

## Em aberto

| # | Pergunta | Por que importa | Como responder |
|---|---|---|---|
| Q-01 | **Público inicial: leigo (H1) ou quem cuida do PC dos outros (H2)?** | Muda as features pagas, o canal e o tom | 5–8 conversas com usuários |
| Q-02 | **Canal de distribuição no Windows:** Microsoft Store, instalador assinado com certificado OV de CA comercial, ou os dois? | SmartScreen; o Azure Artifact Signing não atende o Brasil; afeta o updater (o da Store substitui o do Tauri) e o pagamento | Spike: empacotar um Tauri hello-world para a Store; levantar taxas da Store e preço real de OV (DigiCert/Sectigo não confirmados) |
| Q-03 | ~~Plano grátis exige conta?~~ | Sem planos desde a D-015 | Sem efeito por enquanto |
| Q-04 | Provedor primário de modelo | Qualidade em português simples × custo × tokenizer | Avaliação com tarefas reais do OpenDoo |
| Q-05 | Formato do manifesto: YAML, JSON ou TOML? Exportar como Agent Skill + MCP? | Ergonomia para devs; distribuição em outros agentes | Decidir quando as ações saírem do código (hoje são TypeScript em `src/data/catalog.ts`), com duas ações reais escritas no formato |
| Q-07 | Nome e marca "OpenDoo" estão livres (INPI, domínio, lojas)? | Rebatizar depois do lançamento é caro | Busca rápida antes de um lançamento amplo |
| Q-08 | ~~Licença: qual licença aberta, ou nenhuma?~~ | Respondida pela D-018: MIT | — |
| Q-10 | ~~Quem executa as ações e quem paga o modelo?~~ | Respondida pela D-006 e depois pela D-013, D-014 e D-015: a pessoa usa a IA que já tem (agente, modelo local, OpenRouter ou chave própria) e o OpenDoo não cobra | — |
