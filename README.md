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
python docs/simulacoes/tooltest-local.py qwen3.6-35b-a3b    # loop de ferramentas direto no LM Studio
```

## Releases e atualização automática

1. Atualize o `CHANGELOG.md`: troque `## Unreleased` por `## X.Y.Z`.
2. `npm run version:set X.Y.Z` (troca a versão em `package.json`, `tauri.conf.json` e `Cargo.toml`) e `cargo check` em `src-tauri` para o `Cargo.lock` acompanhar.
3. Commit, `git tag vX.Y.Z` e `git push --follow-tags`.

O workflow `Release` confere se tag, versões e CHANGELOG batem, compila o instalador NSIS assinado e publica o release com o `latest.json`. Rodar o workflow à mão só compila e guarda o instalador como artefato, sem publicar.

O app procura atualização ao abrir, a cada 30 minutos e ao voltar para a janela (desligável em Configurações → Atualizações). O aviso aparece na barra lateral: "Atualizar", "Atualizando 40%" e "Reiniciar". As atualizações são assinadas com a chave em `~/.tauri/doable.key`; sem ela não dá para atualizar quem já instalou, então guarde um backup.

**Repositório privado:** o app só consegue baixar atualizações de um lugar público. O endpoint aponta para `Brunovncs/doable-releases`. Para ligar: crie esse repositório público com um README, crie um token com acesso a ele e configure no repositório do código o segredo `RELEASES_TOKEN` e a variável `RELEASES_REPO=doable-releases`.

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

## Docs

| Documento | Conteúdo |
|---|---|
| [docs/decisoes.md](docs/decisoes.md) | Decidido, proposto e em aberto (comece por D-004, D-005 e D-008) |
| [docs/01-proposta.md](docs/01-proposta.md) | Proposta original de planejamento (anterior à decisão D-004) |
| [docs/02-arquitetura-agentic.md](docs/02-arquitetura-agentic.md) | Como sistemas agentic funcionam, do zero |
| [docs/03-custos.md](docs/03-custos.md) | Preços oficiais (08/11/2026) e simulações de custo |
| [docs/04-plano-de-estudos.md](docs/04-plano-de-estudos.md) | Plano de estudos de arquitetura agentic |
| [docs/05-ia-local.md](docs/05-ia-local.md) | IA local: o que foi implementado, medições e o que falta |
