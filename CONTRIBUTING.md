# Contributing

Thanks for helping. Bug reports, new actions and fixes are all welcome. For anything larger than a fix, open an
issue first so we can agree on the approach before you spend time on it.

## Setup

See [Building](README.md#building) in the README. Before opening a pull request, run the same checks as CI:

```powershell
npm run typecheck; npm run lint; npm test; npm run build
cd src-tauri; cargo fmt --check; cargo clippy --locked --all-targets -- -D warnings; cargo test --locked --lib
```

## Adding an action

Actions live in `src/data/catalog.ts`. Each one needs:

- **A plain name and summary** in Brazilian Portuguese, written for someone who doesn't program (decision D-013 in
  [docs/decisoes.md](docs/decisoes.md)).
- **The MCP servers it uses**, listed in `mcps`. Prefer a built-in group or an MCP already in the catalog. A new
  npm server must be pinned to an exact version, and its read-only tools listed in `readOnly`.
- **`steps`, `can` and `never`.** `never` is a promise to the person, so only list what the tools truly cannot do.
- **Visuals**, if the result has numbers or lists worth drawing: add a parser in `src/agent/visuals/`.

Then run the action with at least one cloud model and one local model, and say which ones in the pull request.

## Conventions

- **Language.** UI text, code comments and the decision log are in Brazilian Portuguese. Identifiers are in
  English.
- **Names.** React components and their CSS modules use PascalCase (`ActionCard.tsx`, `ActionCard.module.css`).
  Other TypeScript files use camelCase (`useLocal.ts`). Rust follows `rustfmt` and Clippy.
- **Where code goes.** `src/data` is static data, `src/state` is app state with no I/O, `src/agent` talks to Rust,
  and `src-tauri` runs every process and file operation and holds every key. The webview makes no network call
  except the leaked-password range lookup (`src/lib/pwned.ts`), and the Content-Security-Policy in
  `src-tauri/tauri.conf.json` enforces that: a new host the webview calls has to be added there.
- **Comments** explain why, not what.
- **`src/components/arc/`** is vendored Arc UI. Don't edit it. Wrap it instead.
- **Decisions.** A choice that changes behavior, security or cost gets an entry in `docs/decisoes.md`: what was
  decided, why, and what would change our mind.
- **Changelog.** Add a line under `## Não lançado` in `CHANGELOG.md` that describes what changed for the person
  using the app.

## Pull requests

Keep each pull request to one change. Say what it does, how you tested it, and which rule in
[SECURITY.md](SECURITY.md#what-must-always-hold) it touches, if any.
