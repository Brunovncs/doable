<h1><img src="src-tauri/icons/128x128.png" width="40" align="absmiddle" alt=""> OpenDoo</h1>

**Make AI actually do things.**
OpenDoo is a Windows app full of ready-made actions, such as *Why is my PC slow?*, *Is this message a scam?*,
*Free up disk space* or *Check my drivers*, that an AI carries out on your own computer. You bring the AI you
already pay for. OpenDoo gives it the right tools, shows what it finds as pictures instead of logs, and asks before
anything changes.

[![Download for Windows](https://img.shields.io/github/v/release/Brunovncs/opendoo-releases?label=Windows&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI%2BPHBhdGggZmlsbD0id2hpdGUiIGQ9Ik0wIDBoMTEuNHYxMS40SDB6TTEyLjYgMEgyNHYxMS40SDEyLjZ6TTAgMTIuNmgxMS40VjI0SDB6TTEyLjYgMTIuNkgyNFYyNEgxMi42eiIvPjwvc3ZnPg%3D%3D&style=for-the-badge&color=7c5cff)](https://github.com/Brunovncs/opendoo-releases/releases/latest)

The app is in Brazilian Portuguese.

## Features

- **One button per task.** 51 actions for the computer, the internet, files, security, money, home, travel and
  shopping. Each one is a short, reviewed set of steps plus the tools it is allowed to use.
- **The AI you already have.** ChatGPT through Codex, Gemini through Antigravity, Claude through Claude Code,
  GitHub Copilot, Cursor and OpenCode, all signed in with your own account. Or a local model in LM Studio or
  Ollama, an OpenRouter account, or an API key from Anthropic, OpenAI or Google.
- **Real tools, not screen scraping.** OpenDoo ships its own MCP servers for the PC, network, files, documents,
  printers, links and reminders. It also runs pinned versions of public ones:
  [agenticdisk](https://www.npmjs.com/package/agenticdisk), the official
  [filesystem server](https://github.com/modelcontextprotocol/servers), DuckDuckGo search, Fetch and Open-Meteo.
- **Nothing changes without a yes.** Every change shows exactly what it will do first, and approving a list
  allows that list and nothing more. Your files only ever go to the Recycle Bin. Windows settings changed through
  agenticdisk are journaled and can be undone; caches and temporary files it clears are deleted for good, and the
  preview says so.
- **Pictures, not logs.** Disk breakdowns, memory meters, blue screens per month, driver ages, weather
  forecasts and search results are drawn from what the tools return.
- **Your secrets stay put.** API keys live in Windows Credential Manager. The leaked-password check never shows
  the password to the AI: only the first 5 characters of its SHA-1 hash go to
  [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords).
- **Plan usage at a glance.** Click your AI in the sidebar to see how much of its 5-hour and weekly limits is
  left, read straight from Claude Code, Codex or Antigravity.
- **Collections.** Group actions into your own categories and share them as a code someone else pastes in.
- **Automatic updates**, signed and applied from inside the app.

## How it works

```mermaid
flowchart LR
  A[Action<br/>steps + allowed tools] --> R{Runner}
  R -->|ACP or CLI| X[Your agent<br/>Codex, Antigravity, Claude Code...]
  R -->|chat API| M[Model loop<br/>local, OpenRouter or API key]
  X --> T[MCP servers over stdio<br/>built-in + pinned npm]
  M --> T
  T -->|change requested| C[Confirmation in OpenDoo]
```

An action is a prompt, the steps it must follow and the MCP servers it may use. When you press it, OpenDoo
either hands it to your agent, passing the MCP servers along through ACP or the agent's CLI, or runs its own
tool-calling loop against a model. Tools that only read run straight away. Anything that writes stops and waits
for you in the conversation. Design decisions, with the evidence behind them, are logged in
[docs/decisoes.md](docs/decisoes.md).

## Install

Download `OpenDoo_<version>_x64-setup.exe` from the
[latest release](https://github.com/Brunovncs/opendoo-releases/releases/latest) and run it.

- **Windows 10 and 11, x64.** It installs to `C:\Program Files\OpenDoo` and keeps your data in
  `%LOCALAPPDATA%\app.opendoo.desktop`.
- **SmartScreen.** The installer is not code-signed yet, so the first run warns you. Choose More info, then
  Run anyway.
- **Node.js.** Actions that use public MCP servers need it, version 24 or newer for the file actions. OpenDoo
  checks the installed version and says what is missing. The built-in tools need nothing extra.
- **An AI.** The first screen walks you through connecting one.

## Building

```powershell
npm install
npm run tauri dev        # the desktop app, with hot reload
```

You need [Node.js](https://nodejs.org) 22 or newer, [rustup](https://rustup.rs) (it installs the Rust version pinned
in `rust-toolchain.toml`), and the Visual Studio Build Tools with the C++ workload. CI runs the same checks as:

```powershell
npm run typecheck; npm run lint; npm test; npm run build
cd src-tauri; cargo fmt --check; cargo clippy --locked --all-targets -- -D warnings; cargo test --locked --lib
```

`npm run dev` serves only the frontend at `http://127.0.0.1:1420`. On its own it shows a page asking you to
open the app, because every action needs the desktop side. Releases are cut from a tag, as described in
[docs/releasing.md](docs/releasing.md).

| Path | What |
|---|---|
| `src/data/` | The catalog (actions, MCP servers, collections), the agents, connection modes and prompts |
| `src/agent/` | Bridge to Rust, the model loop (`runner.ts`), the agent runner, tool routing, result visuals |
| `src/state/` | App state: reducer, run state machines, commands, spending cap; persisted to `localStorage` |
| `src/pages/`, `src/components/` | Screens. `components/arc/` is vendored [Arc UI](https://uiarc.dev) (MIT, see its `LICENSE`) and is not edited |
| `src-tauri/src/` | Agents over ACP and CLIs, the MCP client, built-in tools, local and cloud model clients |

## Privacy

OpenDoo has no server and no account, and it collects no telemetry. Fonts and icons ship with the app, so opening it
contacts no one. What leaves your computer depends on what you choose:

- The text of a conversation goes to the AI you connected, under that provider's terms.
- Web searches go to DuckDuckGo, pages are fetched from their own sites and forecasts come from Open-Meteo.
- Checking a suspicious link fetches that link's own site, without running its scripts, and asks
  [rdap.org](https://rdap.org) when the domain was registered.
- The internet speed test downloads and uploads test data to Cloudflare (`speed.cloudflare.com`).
- The leaked-password check sends 5 characters of a hash to Have I Been Pwned.
- Public MCP servers are downloaded from npm the first time an action needs them.
- Installing an AI agent from inside OpenDoo downloads the vendor's official program: from npm (Claude Code, Codex,
  GitHub Copilot, OpenCode), from GitHub releases (Antigravity) or from Cursor's servers (`downloads.cursor.com`,
  found through the ACP registry on GitHub).
- Update checks and update downloads go to GitHub.

## Reporting a problem

Open an [issue](https://github.com/Brunovncs/opendoo/issues/new/choose). Say which action you ran, which AI you
used and what you expected to happen. Report security problems privately, as described in [SECURITY.md](SECURITY.md).
Want to add an action or fix something? See [CONTRIBUTING.md](CONTRIBUTING.md).

## License and trademarks

The code is open source under the [MIT License](LICENSE).

OpenDoo is not affiliated with OpenAI, Google, Anthropic, GitHub, Microsoft, Cursor or OpenRouter. Their names and
logos identify the services you can connect, and each one's terms apply to its use. Which uses each vendor allows
is documented in [docs/decisoes.md](docs/decisoes.md) (D-014).
