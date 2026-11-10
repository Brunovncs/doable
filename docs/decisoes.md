# Registro de decisões

> Cada entrada: o que, por quê, alternativas descartadas e **o que faria mudar de ideia**.
> Status: **Decidida** (por você) · **Proposta** (minha recomendação, aguarda sua aprovação) · **Em aberto** (precisa de informação).

---

## Decididas

### D-001 · Tauri 2 para desktop (e mobile no futuro) · 08/11/2026
- **Por quê:** frontend web reutilizável entre desktop, mobile e web; sem UI nativa em Rust/GPUI.
- **Consequências verificadas:** sidecars e updater só funcionam no desktop; plugins mobile exigem crate Rust + Kotlin/Swift; o frontend tem de ser SPA estática (sem SSR).

### D-002 · React + TypeScript + Vite no frontend · 08/11/2026

### D-003 · Go para serviços e backend "quando fizer sentido" · 08/11/2026
- Ver P-003 para onde, concretamente.

### D-004 · O botão é um prompt para um agente externo, que instala os MCPs sozinho · 08/11/2026
- **O quê:** cada ação é um prompt que manda o agente do usuário (Claude Code, Codex, Cursor...) verificar e instalar os MCPs necessários e então executar. O Doable não tem motor próprio nesta fase.
- **Por quê (decisão sua):** zero motor para construir, aproveita o ecossistema de MCPs existente.
- **Contra-argumento registrado:** quem decide e executa tudo é o agente, e instalar MCP é rodar código de terceiro (`npx -y`, `uvx`). O texto do prompt vira superfície de ataque se o marketplace aceitar terceiros. O público geral não tem agente instalado.
- **Mitigação já no front:** cada ação mostra o prompt exato, os MCPs com origem e comando, selo de verificado/comunidade e alerta quando há MCP não revisado.
- **Consequência:** P-001, P-002 e P-004 ficam suspensas. O `agenticdisk` não é usado.

### D-006 · Cinco jeitos de rodar as ações, com o Agente do Doable como padrão · 08/11/2026
- **O quê:** na primeira abertura o usuário escolhe quem executa: Agente do Doable (planos Grátis/Plus/Família), plano do ChatGPT ("Sign in with ChatGPT"), conta OpenRouter do usuário (OAuth PKCE), chave de API própria, ou agente externo (Claude Code, Codex CLI, Copilot CLI). Responde Q-10.
- **Regra de segurança derivada:** com o Agente do Doable (e nos modos que usam o agente do Doable com o modelo do usuário), MCP verificado é instalado sem perguntar e MCP da comunidade só com permissão explícita. O agente externo instala por conta própria.
- **Implementado no front (simulado):** boas-vindas, tela "Como as ações rodam", planos com checkout simulado, cota/limite por modo, execução bloqueada quando acaba a cota. Preços (R$ 0/19/29) são de demonstração.
- **Para virar real:** gateway Go com cobrança; Termos Comerciais da Anthropic para rodar o Claude Code; formulário da OpenAI se o app for pago ou não for open source; chaves no cofre do SO.

### D-007 · Modo "IA local" (LM Studio, Ollama, Foundry Local) · 08/11/2026
- **O quê:** sexto modo de execução, sem custo e sem sair do computador. No front, a detecção é simulada.
- **Como integrar de verdade:** o Rust fala com o runtime local (sem CORS), "local" vira mais um provedor na interface de LLM, o modelo passa por um teste de ferramentas e nada vai para a nuvem sem perguntar. Detalhes e fontes em `05-ia-local.md`.

### D-008 · A IA local roda de verdade no app desktop · 08/11/2026
- **O quê:** no app Tauri, o modo IA local fala com o LM Studio ou o Ollama pelo Rust, roda o loop do agente com ferramentas e mostra raciocínio, ferramentas e estatísticas. As ferramentas de leitura do PC são reais e só leem; as de mudança sempre pedem confirmação e ainda não aplicam nada; os outros MCPs continuam simulados e aparecem marcados. No navegador, tudo segue simulado. Exceção à D-005, a pedido seu ("desenvolva a aplicação em Tauri 2 como um software").
- **Por quê assim:** quem fala com a IA é o Rust (sem CORS, só loopback, comandos com permissão explícita). O loop fica em TypeScript porque o estado, as aprovações e a conversa já estão lá; o Rust faz o que precisa de confiança (rede local, leitura do sistema).
- **Regras impostas em código, não no prompt:** explicar antes de propor mudança, sugerir ações encerra o chat, raciocínio desligado por padrão. Medições em `05-ia-local.md`.
- **Mudaria de ideia se:** o loop precisar continuar com o app fechado ou em segundo plano (aí ele desce para o Rust, ver P-001).

### D-009 · MCP de verdade no desktop, com cache e dados só do Doable · 08/11/2026
- **O quê:** o Rust roda MCPs públicos por stdio (`npx -y <pacote>@<versão fixa>`) com um cache npm e uma pasta de dados próprios (`%LOCALAPPDATA%\app.doable.desktop\mcp`). O webview só escolhe pacote e argumentos validados; caminhos entram por marcadores (`{downloads}`, `{data}`). Testado com o agenticdisk instalado do zero pela IA (ver `05-ia-local.md`).
- **Regra de permissão:** instalar MCP da comunidade pede permissão; ferramenta que não se declara só de leitura (`readOnlyHint`) pede confirmação, com o texto exato da prévia quando o MCP fornece (`confirm`).
- **Mudaria de ideia se:** os MCPs precisarem de isolamento mais forte que "processo do usuário" (aí, sandbox por MCP ou só servidores remotos).

### D-010 · Repositório privado, releases assinados, atualização automática · 08/11/2026
- **O quê:** `github.com/Brunovncs/doable` (privado). CI em todo push (tipos, lint, build, `cargo fmt`, `clippy -D warnings`, testes). Tag `vX.Y.Z` gera o instalador NSIS assinado e o `latest.json` com o `tauri-action`. O app procura atualização ao abrir, a cada 30 min e ao voltar para a janela, e mostra "Atualizar / Atualizando 40% / Reiniciar" na barra lateral, no modelo do Ciranda.
- **Código privado, releases públicos (decidido por você em 08/11):** o app baixa atualizações de `Brunovncs/doable-releases` (público, só README e instaladores). A v0.1.0 foi cortada no repositório privado e copiada para o público com `scripts/publish-public.ps1`. Desde 08/11 o token fine-grained em `RELEASES_TOKEN` e a variável `RELEASES_REPO` fazem a tag publicar direto lá; o script fica como plano B, para quando não houver token.
- **Chave de assinatura:** `~/.tauri/doable.key` (senha em `doable.key.password`), também nos segredos do repositório. Perder a chave impede atualizar quem já instalou.

### D-011 · Quais MCPs públicos entram no catálogo, e como as ações os usam · 09/11/2026
- **Critério:** pacote npm que roda com `npx` sem chave nem cadastro, versão fixa, sem script de instalação, código publicado lido na versão fixada, e uso real medido pelo npm. Números de 09/11/2026.
- **Entraram:**
  - `@ericthered926/duckduckgo-mcp-server@0.6.0` (40 mil downloads/semana, MIT, 500 linhas): busca na web e em notícias, só leitura. Comunidade, então pede permissão para instalar.
  - `@modelcontextprotocol/server-filesystem@2.2.0` (oficial, 1,3 milhão/semana) numa segunda entrada, `filesystem-leitura`: modo `--read-only` do próprio servidor em Documentos, Área de Trabalho e Downloads.
  - Os que já estavam (agenticdisk, Fetch, Open-Meteo) ganharam ações novas.
- **Ficaram de fora, com motivo:**
  - `@modelcontextprotocol/server-pdf` (oficial, 2 milhões/semana): só extrai texto por um visualizador embutido (MCP Apps), que o Doable não tem. Ler PDF continua simulado.
  - `wikipedia-mcp` (24 mil/semana): só consulta a Wikipédia em inglês.
  - `@playwright/mcp` (Microsoft, 10 milhões/semana): quase toda ferramenta muda algo (clicar, digitar), o que no Doable vira um pedido de confirmação por clique, e cada página devolve mais texto do que cabe no contexto de 16 mil tokens. Volta à mesa quando houver confirmação por tarefa e um modelo maior.
  - `@wonderwhy-er/desktop-commander` (720 mil/semana): roda comandos de terminal e tem script de pós-instalação com telemetria.
  - Busca com chave (Brave, Tavily, Exa, Firecrawl) e tudo que exige login (Gmail, Agenda, Notion): dependem de guardar credenciais (P-009).
- **Três regras novas no código:** a ação pede o texto de que precisa (link, pergunta) numa caixa antes de o modelo começar; `offer` limita as ferramentas de um MCP entregues ao modelo (o Open-Meteo anuncia 17, as ações usam 3); `labels` troca o nome técnico da ferramenta por uma frase na conversa.
- **Não verificado:** nenhum desses pacotes foi executado nesta sessão (rodar pacote npm de terceiros pelo terminal é bloqueado), então nomes de ferramentas e parâmetros vêm da leitura do código. O Filesystem 2.x declara Node 24 ou mais novo (ver D-012).
- **Mudaria de ideia se:** a busca do DuckDuckGo começar a ser bloqueada com frequência (ela raspa a página de resultados); aí, busca própria no gateway (P-003).

### D-012 · O Doable confere o Node.js antes de rodar um MCP · 09/11/2026
- **O quê:** cada MCP de verdade declara no catálogo (`runtime.node`) a versão principal mínima do Node.js, copiada do `engines` do pacote na versão fixada: agenticdisk, DuckDuckGo e Fetch pedem 18, Open-Meteo 22, Filesystem 24. O Rust roda `node --version` antes do `npx` e, se o Node falta ou é mais antigo, não inicia o MCP e devolve uma frase com a versão pedida, a instalada e o endereço para atualizar. A frase aparece no passo da conversa e vai para o modelo.
- **Por que não voltar o Filesystem para a 1.0.0** (a última sem exigência de Node): ela não tem o `--read-only`, que é o que sustenta "Encontrar um arquivo perdido", e ficou parada: desde a 2.0.0 saíram quatro versões da 2.x e nenhuma da 1.x.
- **Contra-argumento registrado:** o `npx` só avisa quando o Node é mais antigo que o `engines` e roda assim mesmo, e a leitura da 2.2.0 não achou nada exclusivo do Node 24 (as dependências aceitam 20 e 22). Barrar tira "Organizar meus Downloads" e "Encontrar um arquivo perdido" de quem tem o Node 20 ou 22 até atualizar. Ficou barrado porque esse MCP move arquivos da pessoa, e rodá-lo num Node que o autor não cobre troca um erro claro por um comportamento que ninguém testou.
- **Não verificado:** a frase foi conferida com o Node deste PC (22.23.4) pelo teste `real_node`, não numa execução do app com a IA local.
- **Mudaria de ideia se:** o Doable passar a trazer o próprio Node.js (aí a exigência some para a pessoa), ou se o Filesystem relaxar o `engines`.

### D-005 · Fase atual = só front com dados simulados · 08/11/2026
- Marketplace, botões, execução do agente e chat são simulados (`src/data/catalog.ts`, `src/sim/script.ts`). Estado em `localStorage`.
- Tagline "Make anything doable" mantida.

---

## Propostas (aguardam aprovação)

### P-001 · Runtime de ações em TypeScript, como pacote isomórfico sem DOM nem Tauri
- **Por quê:** o mesmo runtime serve desktop, web e mobile; streaming natural para a UI.
- **Alternativas:** runtime em Rust (fronteira mais confiável, mas reimplementar para web/mobile); loop no servidor Go (estado remoto, latência dupla por volta, sem modo local).
- **Condição:** o runtime não é confiável; quem autoriza é o Rust (P-002).
- **Mudaria de ideia se:** as execuções precisarem sobreviver a reloads ou rodar em background por minutos no desktop.

### P-002 · Ferramentas nativas, Permission Broker e SQLite em Rust; `agenticdisk-core` linkado como crate; sem sidecar Go
- **Por quê:** o motor da ação principal já é Rust; o ponto de controle fica ao lado do que protege; um binário só para assinar; o sidecar não vai para o mobile.
- **Mudaria de ideia se:** surgir uma biblioteca local essencial que só existe em Go.

### P-003 · Gateway em Go, stateless por chamada
- **Escopo:** auth, planos e cotas, orçamento por usuário, proxy de LLM neutro (classe → modelo, fallback, medição), catálogo de ações assinadas, ferramentas remotas.
- **Por quê:** chaves dos provedores fora do app; o único lugar confiável para cota; é o seu terreno.

### P-004 · A ação é um workflow tipado (`tool | llm | agent | approval | validate | render`); MCP é uma forma de implementar ferramentas
- **Por quê:** workflow por padrão é mais barato, previsível e testável; agente só onde há decisão que não se toma de antemão.

### P-005 · Ações pedem classe de modelo (`economy | standard | premium`), não nome de modelo
- **Por quê:** independência de fornecedor e reação a mudanças de preço sem republicar ações.

### P-006 · MVP = "Analisar meu PC" (com liberar espaço seguro) + "Verificar golpe"
- **Próxima:** Diagnosticar internet. **Adiadas:** planilha, duplicados.
- **Mudaria de ideia se:** as conversas da Fase 0 mostrarem outra dor dominante.

### P-007 · Marketplace adiado; terceiros primeiro só declarativos; código de terceiros só em WASM
- **Por quê:** partida a frio de mercado de dois lados; evidência de malware em lojas abertas de skills (ClawHub, 2026).

### P-008 · UI: Arc UI como design system; Scrolltide só no site de marketing; componentes de execução próprios
- **Por quê:** o Arc bate com a stack (Vite, React 19, CSS modules, Free MIT); a licença do Scrolltide cobre sites, não apps, e ele entrega prompts, não código; não misturar Tailwind/shadcn com CSS modules.
- **Mudaria de ideia se:** o app ganhar uma superfície de chat de verdade (aí, o assistant-ui).

### P-009 · Credenciais no keychain do SO via Rust; nunca no webview
### P-010 · Arquivos do usuário nunca são apagados definitivamente pelo Doable (sempre Lixeira); configurações sempre com journal e undo

---

## Em aberto

| # | Pergunta | Por que importa | Como responder |
|---|---|---|---|
| Q-01 | **Público inicial: leigo (H1) ou quem cuida do PC dos outros (H2)?** | Muda as features pagas, o canal e o tom | 5–8 conversas na Fase 0 |
| Q-02 | **Canal de distribuição no Windows:** Microsoft Store, instalador assinado com certificado OV de CA comercial, ou os dois? | SmartScreen; o Azure Artifact Signing não atende o Brasil; afeta o updater (o da Store substitui o do Tauri) e o pagamento | Spike: empacotar um Tauri hello-world para a Store; levantar taxas da Store e preço real de OV (DigiCert/Sectigo não confirmados) |
| Q-03 | Plano grátis exige conta? | Conversão × controle de cota | Token anônimo por dispositivo como hipótese inicial |
| Q-04 | Provedor primário de modelo | Qualidade em português simples × custo × tokenizer | Módulo 6 do plano de estudos (avaliação) |
| Q-05 | Formato do manifesto: YAML, JSON ou TOML? Exportar como Agent Skill + MCP? | Ergonomia para devs; distribuição em outros agentes | Decidir na Fase 2, com duas ações reais escritas no formato |
| Q-06 | Quantas horas por semana você tem para o Doable? | Define datas do roadmap e o que cortar | Você |
| Q-07 | Nome e marca "Doable" estão livres (INPI, domínio, lojas)? | Rebatizar depois do lançamento é caro | Busca rápida antes da Fase 4 |
| Q-08 | Licença: core aberto (como o agenticdisk, MIT) ou fechado? | Confiança ("veja o que o app faz no seu PC") × proteção contra cópia | Decidir antes do beta público |
| Q-10 | **Quem executa as ações e quem paga o modelo?** Agente do Doable (assinatura nossa, gateway com OpenRouter), plano do ChatGPT do usuário ("Sign in with ChatGPT"), conta OpenRouter do usuário (OAuth PKCE), chave própria, ou agente externo (Claude Code/Codex) | Define UX do leigo, custo e o que precisa ser construído. Fatos de 08/11/2026: a Anthropic proíbe login Claude.ai e uso de tokens de assinatura em apps de terceiros, mas permite rodar o binário oficial do Claude Code sem modificação com o login do próprio usuário (exige Termos Comerciais); a OpenAI permite plano do ChatGPT em apps open source e locais via self-serve, e apps pagos/hospedados passam por formulário | Recomendação: agente do Doable como padrão + "usar meu plano do ChatGPT" como opção + agentes externos como modo avançado |
| Q-09 | Publicar o agenticdisk antes (npm + MCP Registry)? | Valida o motor com usuários reais e adianta a assinatura de código, que o Doable vai precisar de qualquer jeito | Você |
