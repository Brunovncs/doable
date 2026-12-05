# Releases e atualização automática

Guia de quem mantém o Doable. Para usar o app, veja o [README](../README.md).

## Passo a passo

1. Atualize o `CHANGELOG.md`: troque `## Não lançado` por `## X.Y.Z` (pode ter a data depois: `## X.Y.Z (2026-12-04)`). O texto dessa seção vira as notas do release; seção vazia barra o release.
2. `npm run version:set X.Y.Z` (troca a versão em `package.json`, `tauri.conf.json` e `Cargo.toml`) e `cargo check` em `src-tauri` para o `Cargo.lock` acompanhar.
3. Commit, `git tag -a vX.Y.Z -m vX.Y.Z` e `git push --follow-tags` (o `--follow-tags` só envia tags anotadas; um `git tag vX.Y.Z` simples precisa de `git push origin vX.Y.Z`).

O workflow `Release` primeiro roda os mesmos portões do CI (`ci.yml`: tipos, lint, testes, build, `npm audit`, `cargo fmt`, `clippy`, testes Rust e `cargo deny`) e confere se tag, versões e CHANGELOG batem (`node scripts/version.mjs check vX.Y.Z`). Só então compila o instalador NSIS assinado e publica o release com o `latest.json`. No fim, confere se o endereço que o app consulta anuncia a versão nova com assinatura. Rodar o workflow à mão passa pelos portões e só compila, guardando o instalador como artefato.

**Pré-lançamento:** uma tag com hífen (`v0.3.0-beta.1`) cria um release marcado como pré-lançamento e sem `latest.json`. O GitHub não o trata como "latest", então o updater de quem já instalou não o vê; quem quiser testar baixa o instalador da página do release.

**Rascunho:** com a variável `RELEASE_DRAFT=true` no repositório, o release nasce como rascunho para conferir antes de publicar à mão. Rascunho também não é "latest": as instalações só recebem a versão quando você publica. Nesse modo a conferência do `latest.json` não roda; confira depois de publicar abrindo `https://github.com/Brunovncs/doable-releases/releases/latest/download/latest.json`.

**A chave de assinatura** (`TAURI_SIGNING_PRIVATE_KEY` e a senha, nos segredos do repositório) só chega ao passo que compila o Rust e assina. O front é compilado num passo anterior, sem ela, e o passo do Tauri recebe um `--config` que apaga o `beforeBuildCommand`. Risco que sobra: os build scripts (`build.rs`) e as macros das dependências Rust rodam nesse passo, com a chave no ambiente; o `--locked` e o `cargo deny` reduzem, não eliminam. Sem a chave privada não dá para atualizar quem já instalou, então guarde um backup fora do repositório.

**Rust:** a versão vem do `rust-toolchain.toml`, igual no CI, no release e na máquina de quem contribui. Para subir, troque o `channel` lá e rode o `clippy`.

**Instalador** (`src-tauri/windows/`): o NSIS do Tauri com um modelo próprio (`installer.nsi`, partindo do da tauri-cli 2.12.4) e textos revisados (`PortugueseBR.nsh`, `English.nsh`). Instala para o computador em `C:\Program Files\Doable` (pede administrador, e cada atualização também), com os dados por usuário em `%LOCALAPPDATA%\app.doable.desktop`; uma instalação antiga por usuário, como a v0.1.0, é removida mantendo os dados e os atalhos que ela tinha. No fim pergunta por menu Iniciar, área de trabalho e abrir o app; reinstalar atualiza no lugar e respeita os atalhos escolhidos; o desinstalador pergunta se mantém os dados ou remove tudo (`%LOCALAPPDATA%\app.doable.desktop`). Linha de comando: `/S` silencioso, `/D=pasta`, `/NS` sem atalhos; o updater usa `/P /R /UPDATE`, que não mexe nos atalhos. A imagem lateral sai de `pwsh scripts/installer-sidebar.ps1`, uma por escala de tela, com a frase de `bundle.shortDescription`; o instalador usa a da tela. Para compilar só o instalador, sem assinar a atualização: `npx tauri build --bundles nsis --config '{"bundle":{"createUpdaterArtifacts":false}}'`.

**Modelo NSIS e atualizações do Tauri:** o Dependabot junta `@tauri-apps/*` e as crates `tauri*` num pull request só. O job "Instalador NSIS" do CI gera o instalador nesses pull requests, toda segunda e quando rodado à mão. Se ele falhar depois de uma atualização, compare o `installer.nsi` com o modelo da tauri-cli nova e traga as mudanças antes de aceitar.

O app procura atualização ao abrir, a cada 30 minutos e ao voltar para a janela (desligável em Configurações → Atualizações). O aviso aparece na barra lateral: "Atualizar", "Atualizando 40%" e "Reiniciar".

**Onde ficam os instaladores:** em `Brunovncs/doable-releases` (só README e releases), que é de onde o app baixa as atualizações (`plugins.updater.endpoints` no `tauri.conf.json`). O código, público, fica em `Brunovncs/doable`. As instalações existentes procuram atualização naquele endereço, então ele não pode mudar sem um release de transição.

- **Automático (configurado):** o segredo `RELEASES_TOKEN` (token *fine-grained* com acesso só a `doable-releases`, **Contents: Read and write**) e a variável `RELEASES_REPO=doable-releases` fazem a tag publicar direto no repositório dos instaladores. O primeiro passo do workflow confere o token em segundos; quando ele vencer, crie outro e rode `gh secret set RELEASES_TOKEN --repo Brunovncs/doable` num terminal seu, colando o valor quando pedir.
- **Sem token:** apague a variável (`gh variable delete RELEASES_REPO --repo Brunovncs/doable`) e o release fica neste repositório. Depois rode `pwsh scripts/publish-public.ps1 vX.Y.Z`, que copia instalador, assinatura e `latest.json` para o repositório dos instaladores, aponta o `latest.json` para lá e confere se o endereço do updater responde. `-DryRun` só mostra o que faria.
