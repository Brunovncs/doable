# Doable

*Make anything doable.* Caixa de ferramentas de ações para o público geral. Cada botão é um prompt para o seu agente, que instala sozinho os MCPs de que precisa.

**Status:** no app desktop, o modo **IA local** roda de verdade com o LM Studio ou o Ollama (ferramentas de leitura do PC reais, mudanças sempre com confirmação e ainda simuladas). Os outros modos, o marketplace e os MCPs que não leem o PC continuam simulados. No navegador, tudo é simulado.

## Rodar

```powershell
npm install
npm run tauri dev    # app desktop (Tauri 2), com a IA local de verdade
npm run dev          # só o front no navegador, em http://localhost:1420 (simulado)
```

Para a IA local: abra o LM Studio, ligue o servidor (`lms server start`) e escolha o modelo em **Como as ações rodam → IA local**. O Doable carrega o modelo sozinho na primeira execução. Modelo testado: Qwen3.6 35B A3B (UD-IQ4_XS) numa RTX 5070 de 12 GB com 32 GB de RAM.

## Verificar

```powershell
npm run typecheck; npm run lint; npm run build
cd src-tauri; cargo test --lib; cargo clippy --lib --tests
cargo test --lib print_real_tools -- --ignored --nocapture   # roda as ferramentas nativas neste PC
cargo test --lib real_node -- --ignored --nocapture          # lê o Node.js deste PC e diz quais MCPs ele atende
python docs/simulacoes/tooltest-local.py qwen3.6-35b-a3b    # loop de ferramentas direto no LM Studio
```

## Releases e atualização automática

1. Atualize o `CHANGELOG.md`: troque `## Não lançado` por `## X.Y.Z`.
2. `npm run version:set X.Y.Z` (troca a versão em `package.json`, `tauri.conf.json` e `Cargo.toml`) e `cargo check` em `src-tauri` para o `Cargo.lock` acompanhar.
3. Commit, `git tag vX.Y.Z` e `git push --follow-tags`.

O workflow `Release` confere se tag, versões e CHANGELOG batem, compila o instalador NSIS assinado e publica o release com o `latest.json`. Rodar o workflow à mão só compila e guarda o instalador como artefato, sem publicar.

**Instalador** (`src-tauri/windows/`): o NSIS do Tauri com um modelo próprio (`installer.nsi`, partindo do da tauri-cli 2.12.4) e textos revisados (`PortugueseBR.nsh`, `English.nsh`). Instala para o computador em `C:\Program Files\Doable` (pede administrador, e cada atualização também), com os dados por usuário em `%LOCALAPPDATA%\app.doable.desktop`; uma instalação antiga por usuário, como a v0.1.0, é removida mantendo os dados e os atalhos que ela tinha. No fim pergunta por menu Iniciar, área de trabalho e abrir o app; reinstalar atualiza no lugar e respeita os atalhos escolhidos; o desinstalador pergunta se mantém os dados ou remove tudo (`%LOCALAPPDATA%\app.doable.desktop`). Linha de comando: `/S` silencioso, `/D=pasta`, `/NS` sem atalhos; o updater usa `/P /R /UPDATE`, que não mexe nos atalhos. A imagem lateral sai de `pwsh scripts/installer-sidebar.ps1`, uma por escala de tela, e o instalador usa a da tela. Para compilar só o instalador, sem assinar a atualização: `npx tauri build --bundles nsis --config '{"bundle":{"createUpdaterArtifacts":false}}'`.

O app procura atualização ao abrir, a cada 30 minutos e ao voltar para a janela (desligável em Configurações → Atualizações). O aviso aparece na barra lateral: "Atualizar", "Atualizando 40%" e "Reiniciar". As atualizações são assinadas com a chave em `~/.tauri/doable.key`; sem ela não dá para atualizar quem já instalou, então guarde um backup.

**Repositório privado:** o código fica em `Brunovncs/doable` (privado) e os instaladores em `Brunovncs/doable-releases` (público, só README e releases), que é de onde o app baixa as atualizações. É o padrão para app de código fechado distribuído pelo GitHub.

- **Automático (configurado):** o segredo `RELEASES_TOKEN` (token *fine-grained* com acesso só a `doable-releases`, **Contents: Read and write**) e a variável `RELEASES_REPO=doable-releases` fazem a tag publicar direto no repositório público. O primeiro passo do workflow confere o token em segundos; quando ele vencer, crie outro e rode `gh secret set RELEASES_TOKEN --repo Brunovncs/doable` num terminal seu, colando o valor quando pedir.
- **Sem token:** apague a variável (`gh variable delete RELEASES_REPO --repo Brunovncs/doable`) e o release volta para o repositório privado. Depois rode `pwsh scripts/publish-public.ps1 vX.Y.Z`, que copia instalador, assinatura e `latest.json` para o público, aponta o `latest.json` para lá e confere se o endereço do updater responde. `-DryRun` só mostra o que faria.

## Onde está cada coisa

| Caminho | O quê |
|---|---|
| `src/data/catalog.ts` | Ações, MCPs, categorias e coleções |
| `src/data/prompt.ts` | Monta o prompt que cada botão entrega ao agente |
| `src/data/connections.ts`, `src/data/local.ts` | Os 6 jeitos de rodar as ações, planos, runtimes locais e modelos indicados |
| `src/agent/` | IA local: ponte com o Rust (`bridge.ts`), loop do agente (`runner.ts`), ferramentas (`tools.ts`), prompts |
| `src/sim/script.ts` | Roteiro simulado das execuções nos outros modos e no navegador |
| `src/state/` | Estado do app (reducer, provider, motor das execuções simuladas, `metering.ts`), persistido em `localStorage` (`doable:v2`) |
| `src/pages/`, `src/components/` | Telas. A configuração da IA local fica em `src/components/local/` |
| `src/components/arc/` | Componentes do [Arc UI](https://uiarc.dev) (instalados via shadcn, não editar) |
| `src-tauri/src/local.rs` | Cliente do LM Studio e do Ollama (só loopback), streaming e cancelamento |
| `src-tauri/src/tools.rs`, `hardware.rs` | Ferramentas nativas só de leitura e leitura do hardware (DXGI) |
| `src-tauri/src/mcp.rs` | Cliente MCP por stdio; os MCPs ficam num job do Windows e morrem junto com o app |
| `src-tauri/windows/` | Modelo e textos do instalador NSIS, imagem lateral |
| `src-tauri/app-icon.svg` | Fonte do ícone. `npx tauri icon src-tauri/app-icon.svg` gera `src-tauri/icons/` (apague as pastas `android` e `ios` que ele cria); a cópia em `public/doable.svg` é a marca da barra lateral e o favicon |

## Docs

| Documento | Conteúdo |
|---|---|
| [docs/decisoes.md](docs/decisoes.md) | Decidido, proposto e em aberto (comece por D-004, D-005 e D-008) |
| [docs/01-proposta.md](docs/01-proposta.md) | Proposta original de planejamento (anterior à decisão D-004) |
| [docs/02-arquitetura-agentic.md](docs/02-arquitetura-agentic.md) | Como sistemas agentic funcionam, do zero |
| [docs/03-custos.md](docs/03-custos.md) | Preços oficiais (08/11/2026) e simulações de custo |
| [docs/04-plano-de-estudos.md](docs/04-plano-de-estudos.md) | Plano de estudos de arquitetura agentic |
| [docs/05-ia-local.md](docs/05-ia-local.md) | IA local: o que foi implementado, medições e o que falta |
