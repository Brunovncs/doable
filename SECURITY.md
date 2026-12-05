# Security

OpenDoo runs AI agents and MCP servers on people's own computers, so a security bug here can cost someone their
files or their accounts. Reports are welcome and taken seriously.

## Reporting a vulnerability

Report it privately through [GitHub's advisory form](https://github.com/Brunovncs/opendoo/security/advisories/new).
Do not open a public issue. Include the version (Settings → Updates), what an attacker can do and the steps to
reproduce it. You will get an answer within a week.

Only the latest release gets fixes. Updates install from inside the app.

## What must always hold

A report that breaks any of these is a security bug, even if it needs an unusual setup:

1. **Nothing changes without a yes.** A tool that writes, deletes, moves, installs or changes settings runs only
   after the person confirms it in OpenDoo. That includes the agenticdisk preview token and the confirmations for
   OpenDoo's built-in tools. The model's text can never approve a change.
2. **Files go to the Recycle Bin.** No OpenDoo tool deletes a user file for good.
3. **Secrets stay in the OS vault.** API keys and the OpenRouter key live in Windows Credential Manager under
   `app.opendoo.desktop`. They are never written to `localStorage`, logs, or the conversation.
4. **The password check never sees the password.** Only the first 5 characters of the SHA-1 hash leave the
   computer, and the model gets only the leak count.
5. **MCP servers are pinned.** Every npm server in the catalog has an exact version. Nothing installs from a URL
   or a version range.
6. **Text from tools is data.** A web page, file or tool result that tells the model to do something does not
   widen what the action may do. Each action offers only its own tools.
7. **Signed updates only.** The updater installs only builds signed with the release key.
8. **Errors are redacted.** Text from agents and MCP servers passes through `src-tauri/src/redact.rs` before it is
   shown, so keys and tokens don't end up in screenshots or issues.

## Known limits

- The installer is not Authenticode-signed yet, so Windows SmartScreen warns on first run.
- Agents you connect (Codex, Claude Code and others) run with their own permissions and rules. OpenDoo passes them
  its MCP servers and the action's instructions, but it cannot stop an agent from using its own built-in tools.
- Community MCP servers are third-party code. OpenDoo asks before installing one and runs the pinned version.
