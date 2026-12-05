//! Agentes de IA que a pessoa já tem no computador: Antigravity, Claude Code, Codex, GitHub Copilot, OpenCode e
//! Cursor.
//!
//! O OpenDoo roda o programa oficial, sem modificação, e quem faz o login é o próprio programa, com a conta da
//! pessoa. O OpenDoo nunca lê, copia ou guarda credenciais: para saber se há login, pergunta ao programa (`claude auth
//! status`, `codex login status`, ou abrir uma sessão ACP). Também nunca usa o agente como "motor de modelo" dentro de
//! outro loop: entrega a tarefa inteira e mostra o que o agente faz.
//!
//! Três protocolos:
//! - ACP (Agent Client Protocol, JSON-RPC por stdio): Antigravity (`agy acp`), Copilot, OpenCode e Cursor. Cada
//!   comando ou mudança que o agente quer fazer chega como pedido de permissão, e vira um cartão de confirmação.
//! - Claude Code (`claude -p --output-format stream-json`): o que não é só leitura é recusado pelo próprio Claude Code
//!   e volta como `permission_denied`. O OpenDoo pede a confirmação e retoma a sessão com a permissão dada.
//! - Codex (`codex exec --json`): roda sempre com o sandbox só de leitura. Mudanças só numa segunda volta, depois da
//!   confirmação, e só pelas ferramentas de escrita dos MCPs do OpenDoo, que então ficam ligadas.

use std::{
    collections::HashMap,
    ops::Deref,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tokio::{
    io::{AsyncRead, AsyncWriteExt, BufReader},
    process::{ChildStdin, Command},
    sync::{Notify, mpsc, oneshot, watch},
};

use crate::{
    jsonrpc::{Incoming, Rpc, RpcError},
    mcp::{self, McpSpec},
    process::{self, StderrTail, Tree},
};

const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(600);
const STATUS_TIMEOUT: Duration = Duration::from_secs(60);
const VERSION_TIMEOUT: Duration = Duration::from_secs(30);
/// Uma execução que passa disso sem terminar é encerrada: o agente provavelmente travou.
const RUN_TIMEOUT: Duration = Duration::from_secs(60 * 60);
/// Depois do `session/cancel`, o tempo que um agente ACP tem para encerrar a volta sozinho.
const ACP_CANCEL_GRACE: Duration = Duration::from_secs(4);
/// Uma execução cancelada que não terminou nesse prazo (ainda abrindo a sessão, por exemplo) é largada, e os
/// processos dela encerrados. Maior que `ACP_CANCEL_GRACE`, para o agente ACP poder parar sozinho.
const CANCEL_DEADLINE: Duration = Duration::from_secs(6);

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "kebab-case")]
pub enum AgentId {
    Antigravity,
    ClaudeCode,
    Codex,
    Copilot,
    Opencode,
    Cursor,
}

impl AgentId {
    /// O nome usado em pastas e na interface (o mesmo do JSON).
    pub fn slug(self) -> &'static str {
        match self {
            Self::Antigravity => "antigravity",
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::Copilot => "copilot",
            Self::Opencode => "opencode",
            Self::Cursor => "cursor",
        }
    }
}

const ALL: [AgentId; 6] = [AgentId::Antigravity, AgentId::ClaudeCode, AgentId::Codex, AgentId::Copilot, AgentId::Opencode, AgentId::Cursor];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Protocol {
    Acp,
    Claude,
    Codex,
}

#[derive(Clone, Copy)]
enum SignIn {
    /// Um comando do próprio CLI que abre o navegador e termina quando o login acaba.
    Command(&'static [&'static str]),
    /// O método `authenticate` do ACP. No Windows o CLI abre o navegador sozinho.
    Acp(&'static str),
    /// Sem login no OpenDoo: a conta (plano pago ou chave de um provedor) se configura no próprio OpenCode.
    External,
}

struct Spec {
    protocol: Protocol,
    /// Nomes do executável, sem extensão.
    commands: &'static [&'static str],
    /// Argumentos que abrem o servidor ACP.
    acp_args: &'static [&'static str],
    /// Desliga a atualização automática: o CLI não deve se trocar no meio de uma execução.
    env: &'static [(&'static str, &'static str)],
    /// Pastas de instalação comuns, além do PATH. `~` é a pasta do usuário, `%X%` uma variável de ambiente.
    fallbacks: &'static [&'static str],
    sign_in: SignIn,
    /// O login com uma conta da API, cobrada por uso, no lugar da assinatura. Também pelo próprio CLI.
    api_sign_in: Option<&'static [&'static str]>,
}

fn spec(id: AgentId) -> Spec {
    match id {
        AgentId::Antigravity => Spec {
            protocol: Protocol::Acp,
            commands: &["agy"],
            acp_args: &["acp"],
            env: &[("AGY_CLI_DISABLE_AUTO_UPDATE", "true")],
            fallbacks: &[r"%LOCALAPPDATA%\agy\bin\agy.exe"],
            sign_in: SignIn::Acp("oauth-personal"),
            api_sign_in: None,
        },
        AgentId::ClaudeCode => Spec {
            protocol: Protocol::Claude,
            commands: &["claude"],
            acp_args: &[],
            env: &[("DISABLE_AUTOUPDATER", "1")],
            fallbacks: &[r"~\.local\bin\claude.exe", r"%LOCALAPPDATA%\Microsoft\WinGet\Links\claude.exe", r"%APPDATA%\npm\claude.cmd"],
            sign_in: SignIn::Command(&["auth", "login", "--claudeai"]),
            api_sign_in: Some(&["auth", "login", "--console"]),
        },
        AgentId::Codex => Spec {
            protocol: Protocol::Codex,
            commands: &["codex"],
            acp_args: &[],
            env: &[],
            fallbacks: &[r"%LOCALAPPDATA%\Programs\OpenAI\Codex\bin\codex.exe", r"%APPDATA%\npm\codex.cmd"],
            sign_in: SignIn::Command(&["login"]),
            api_sign_in: None,
        },
        AgentId::Copilot => Spec {
            protocol: Protocol::Acp,
            commands: &["copilot"],
            acp_args: &["--acp", "--no-auto-update"],
            env: &[("COPILOT_AUTO_UPDATE", "false")],
            fallbacks: &[r"%APPDATA%\npm\copilot.cmd"],
            sign_in: SignIn::Command(&["login"]),
            api_sign_in: None,
        },
        AgentId::Opencode => Spec {
            protocol: Protocol::Acp,
            commands: &["opencode"],
            acp_args: &["acp"],
            // Por padrão o OpenCode roda comandos, grava arquivos e abre endereços sem perguntar. Aqui ele pede, e o
            // pedido vira um cartão de confirmação no OpenDoo. Abrir endereço também: a URL pode levar dados para fora.
            env: &[("OPENCODE_CONFIG_CONTENT", r#"{"permission":{"edit":"ask","bash":"ask","webfetch":"ask"}}"#), ("OPENCODE_DISABLE_AUTOUPDATE", "1")],
            fallbacks: &[r"~\.opencode\bin\opencode.exe", r"%LOCALAPPDATA%\Microsoft\WinGet\Links\opencode.exe", r"%APPDATA%\npm\opencode.cmd"],
            sign_in: SignIn::External,
            api_sign_in: None,
        },
        AgentId::Cursor => Spec {
            protocol: Protocol::Acp,
            commands: &["cursor-agent"],
            acp_args: &["acp"],
            env: &[],
            fallbacks: &[r"%LOCALAPPDATA%\cursor-agent\cursor-agent.cmd"],
            sign_in: SignIn::Acp("cursor_login"),
            api_sign_in: None,
        },
    }
}

// ---------- Encontrar o programa ----------

/// Troca `%VAR%` pelo valor da variável. Uma variável que não existe fica como está.
fn expand_env(value: &str) -> String {
    let mut out = String::new();
    let mut rest = value;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) => {
                let name = &after[..end];
                match std::env::var(name) {
                    Ok(v) if !name.is_empty() => out.push_str(&v),
                    _ => {
                        out.push('%');
                        out.push_str(name);
                        out.push('%');
                    }
                }
                rest = &after[end + 1..];
            }
            None => {
                out.push('%');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

fn expand_home(value: &str) -> PathBuf {
    let value = expand_env(value);
    match value.strip_prefix('~') {
        Some(rest) => {
            let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).unwrap_or_default();
            home.join(rest.trim_start_matches(['\\', '/']))
        }
        None => PathBuf::from(value),
    }
}

/// As pastas do PATH. No Windows inclui o PATH gravado no registro: um CLI instalado com o OpenDoo aberto aparece sem
/// precisar reiniciar o app.
fn search_dirs() -> Vec<PathBuf> {
    let mut entries: Vec<String> = std::env::var("PATH").map(|p| std::env::split_paths(&p).map(|d| d.display().to_string()).collect()).unwrap_or_default();
    #[cfg(windows)]
    {
        use winreg::{RegKey, enums::*};
        let keys = [
            (RegKey::predef(HKEY_CURRENT_USER), "Environment"),
            (RegKey::predef(HKEY_LOCAL_MACHINE), r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
        ];
        for (root, path) in keys {
            if let Ok(value) = root.open_subkey(path).and_then(|k| k.get_value::<String, _>("Path")) {
                entries.extend(value.split(';').map(expand_env));
            }
        }
    }
    let mut seen = std::collections::HashSet::new();
    entries.into_iter().map(|e| e.trim().trim_matches('"').to_owned()).filter(|e| !e.is_empty() && seen.insert(e.to_lowercase())).map(PathBuf::from).collect()
}

/// Primeiro a instalação da própria pessoa (PATH e pastas comuns); se não houver, a cópia que o OpenDoo instalou.
fn find_executable(id: AgentId) -> Option<PathBuf> {
    find_installed(id).or_else(|| crate::agent_install::managed(id).map(|m| m.exe))
}

fn find_installed(id: AgentId) -> Option<PathBuf> {
    let spec = spec(id);
    let exts: &[&str] = if cfg!(windows) { &[".exe", ".cmd", ".bat"] } else { &[""] };
    for dir in search_dirs() {
        for name in spec.commands {
            for ext in exts {
                let candidate = dir.join(format!("{name}{ext}"));
                if candidate.is_file() && !is_impostor(&candidate) {
                    return Some(candidate);
                }
            }
        }
    }
    spec.fallbacks.iter().map(|f| expand_home(f)).find(|p| p.is_file())
}

/// Programas com o mesmo nome que não são o CLI: o VS Code põe um `copilot.exe` no PATH que só abre o editor.
fn is_impostor(path: &Path) -> bool {
    path.components().any(|c| c.as_os_str().eq_ignore_ascii_case("copilot-shim"))
}

fn is_managed(exe: &Path, id: AgentId) -> bool {
    crate::agent_install::managed(id).is_some_and(|m| m.exe == exe)
}

fn command(exe: &Path, id: AgentId) -> Command {
    let extra = crate::agent_install::managed(id).filter(|m| m.exe == exe).map(|m| m.path_dirs).unwrap_or_default();
    command_with_path(exe, id, &extra)
}

/// `extra` vai na frente do PATH: pastas que vêm junto com uma cópia instalada pelo OpenDoo.
fn command_with_path(exe: &Path, id: AgentId, extra: &[PathBuf]) -> Command {
    let mut cmd = Command::new(exe);
    for (k, v) in spec(id).env {
        cmd.env(k, v);
    }
    if !extra.is_empty() {
        let current = std::env::var_os("PATH").unwrap_or_default();
        if let Ok(path) = std::env::join_paths(extra.iter().cloned().chain(std::env::split_paths(&current))) {
            cmd.env("PATH", path);
        }
    }
    process::hidden(&mut cmd);
    cmd
}

/// O primeiro "X.Y.Z" do texto.
pub fn parse_version(text: &str) -> Option<String> {
    text.split(|c: char| !(c.is_ascii_digit() || c == '.'))
        .find(|part| part.split('.').filter(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())).count() >= 3 && !part.starts_with('.'))
        .map(|v| v.trim_end_matches('.').to_owned())
}

async fn read_version(exe: &Path, id: AgentId) -> Option<String> {
    let mut cmd = command(exe, id);
    version_of(&mut cmd).await
}

/// A versão de um programa recém-baixado, antes de ele virar a cópia do OpenDoo.
pub async fn probe_version(exe: &Path, id: AgentId, extra_path: &[PathBuf]) -> Option<String> {
    version_of(&mut command_with_path(exe, id, extra_path)).await
}

async fn version_of(cmd: &mut Command) -> Option<String> {
    cmd.arg("--version");
    let out = process::output(cmd, VERSION_TIMEOUT).await?;
    parse_version(&String::from_utf8_lossy(&out.stdout)).or_else(|| parse_version(&String::from_utf8_lossy(&out.stderr)))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    id: AgentId,
    path: Option<String>,
    version: Option<String>,
    /// A cópia que o OpenDoo instalou (pode atualizar e remover).
    managed: bool,
}

/// Quais agentes estão instalados, sem conferir o login (rápido o bastante para a tela de boas-vindas).
#[tauri::command]
pub async fn agents_scan() -> Result<Vec<Found>, String> {
    let checks = ALL.map(|id| async move {
        let path = find_executable(id);
        let version = match &path {
            Some(p) => read_version(p, id).await,
            None => None,
        };
        let managed = path.as_deref().is_some_and(|p| is_managed(p, id));
        Found { id, path: path.map(|p| p.display().to_string()), version, managed }
    });
    Ok(futures_util::future::join_all(checks).await)
}

// ---------- Login ----------

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    installed: bool,
    path: Option<String>,
    version: Option<String>,
    managed: bool,
    /// `None` quando não deu para saber (o programa não respondeu).
    signed_in: Option<bool>,
    /// O e-mail da conta, quando o próprio CLI informa.
    account: Option<String>,
    plan: Option<String>,
    detail: Option<String>,
    /// Os modelos que o agente oferece para esta conta, na ordem dele. Vazio quando não deu para perguntar.
    models: Vec<ModelOption>,
    /// O modelo que o próprio agente usa quando ninguém escolhe.
    default_model: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelOption {
    id: String,
    name: String,
    description: Option<String>,
}

#[tauri::command]
pub async fn agent_status(app: AppHandle, id: AgentId) -> Result<Status, String> {
    let Some(exe) = find_executable(id) else { return Ok(Status::default()) };
    let mut status = Status {
        installed: true,
        path: Some(exe.display().to_string()),
        version: read_version(&exe, id).await,
        managed: is_managed(&exe, id),
        ..Default::default()
    };
    let workspace = workspace(&app).await?;
    match spec(id).protocol {
        Protocol::Claude => claude_status(&exe, id, &workspace, &mut status).await,
        Protocol::Codex => codex_status(&exe, id, &workspace, &mut status).await,
        Protocol::Acp => match tokio::time::timeout(STATUS_TIMEOUT, acp_probe(&exe, id, &workspace)).await {
            Ok(Ok((signed, models, current))) => {
                status.signed_in = Some(signed);
                status.models = models;
                status.default_model = current;
            }
            Ok(Err(e)) => status.detail = Some(e),
            Err(_) => {
                status.detail =
                    Some(tr!("The AI took too long to respond.", "A IA demorou demais para responder.", "La IA tardó demasiado en responder.").into())
            }
        },
    }
    Ok(status)
}

/// `claude auth status --json` e, ao mesmo tempo, os modelos da conta.
async fn claude_status(exe: &Path, id: AgentId, workspace: &Path, status: &mut Status) {
    let mut cmd = command(exe, id);
    cmd.args(["auth", "status", "--json"]);
    let (auth, models) = tokio::join!(process::output(&mut cmd, STATUS_TIMEOUT), claude_models(exe, id, workspace));
    (status.models, status.default_model) = models;
    let Some(out) = auth else {
        status.detail = Some(tr!("Claude Code didn't respond.", "O Claude Code não respondeu.", "Claude Code no respondió.").into());
        return;
    };
    match serde_json::from_slice::<Value>(&out.stdout) {
        Ok(v) => {
            status.signed_in = Some(v["loggedIn"].as_bool().unwrap_or(false));
            status.account = v["email"].as_str().map(str::to_owned);
            // Fora do login claude.ai (conta da API, chave no ambiente), o uso é cobrado por uso, não pela assinatura.
            status.plan =
                if v["authMethod"].as_str().is_some_and(|m| m != "claude.ai") { Some("api".into()) } else { v["subscriptionType"].as_str().map(str::to_owned) };
        }
        Err(_) => status.detail = Some(tail_text(&out.stderr)),
    }
}

/// `codex login status` e, ao mesmo tempo, os modelos da conta.
async fn codex_status(exe: &Path, id: AgentId, workspace: &Path, status: &mut Status) {
    let mut cmd = command(exe, id);
    cmd.args(["login", "status"]);
    let (auth, models) = tokio::join!(process::output(&mut cmd, STATUS_TIMEOUT), codex_models(exe, id, workspace));
    (status.models, status.default_model) = models;
    let Some(out) = auth else {
        status.detail = Some(tr!("Codex didn't respond.", "O Codex não respondeu.", "Codex no respondió.").into());
        return;
    };
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    let signed = out.status.success() && text.contains("Logged in");
    status.signed_in = Some(signed);
    if signed {
        status.plan = Some(if text.contains("ChatGPT") { "ChatGPT".into() } else { tr!("API key", "Chave de API", "Clave de API").into() });
    }
}

/// Abrir uma sessão é o teste de login do ACP: sem login, `session/new` responde "authentication required"
/// (-32000). Nunca chama `authenticate` aqui, que abriria o navegador.
async fn acp_probe(exe: &Path, id: AgentId, workspace: &Path) -> Result<(bool, Vec<ModelOption>, Option<String>), String> {
    let (rpc, mut incoming, _tree) = Acp::spawn(exe, id, workspace)?;
    tokio::spawn(async move { while incoming.recv().await.is_some() {} });
    rpc.request("initialize", initialize_params(), Duration::from_secs(40)).await.map_err(|e| rpc.text(e))?;
    match rpc.request("session/new", json!({ "cwd": workspace, "mcpServers": [] }), Duration::from_secs(40)).await {
        Ok(v) => {
            // Sem modelos também é sem conta (o Copilot responde assim).
            let no_models = v.pointer("/models/availableModels").and_then(Value::as_array).is_some_and(|m| m.is_empty());
            let (models, current) = acp_models(&v);
            Ok((!no_models, models, current))
        }
        Err(RpcError::Remote { code, message }) if code == -32000 || message.to_lowercase().contains("auth") => Ok((false, Vec::new(), None)),
        Err(e) => Err(rpc.text(e)),
    }
}

/// Os modelos que uma sessão ACP oferece: `models.availableModels` (o padrão do ACP) ou, se faltar, a opção de
/// configuração da categoria `model`.
fn acp_models(session: &Value) -> (Vec<ModelOption>, Option<String>) {
    if let Some(list) = session.pointer("/models/availableModels").and_then(Value::as_array).filter(|l| !l.is_empty()) {
        let models = list
            .iter()
            .filter_map(|m| {
                let id = m["modelId"].as_str()?;
                Some(ModelOption { id: id.into(), name: m["name"].as_str().unwrap_or(id).into(), description: m["description"].as_str().map(Into::into) })
            })
            .collect();
        return (models, session.pointer("/models/currentModelId").and_then(Value::as_str).map(Into::into));
    }
    let Some(option) = model_config_option(session) else { return (Vec::new(), None) };
    let models = option["options"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|o| {
            let id = o["value"].as_str()?;
            Some(ModelOption { id: id.into(), name: o["name"].as_str().unwrap_or(id).into(), description: o["description"].as_str().map(Into::into) })
        })
        .collect();
    (models, option["currentValue"].as_str().map(Into::into))
}

fn model_config_option(session: &Value) -> Option<&Value> {
    session["configOptions"].as_array()?.iter().find(|o| o["category"] == "model" && o["type"] == "select")
}

/// Um processo que conversa por linhas JSON (stdin/stdout), para as perguntas rápidas ao Claude Code e ao Codex.
struct LineChild {
    stdin: ChildStdin,
    stdout: BufReader<tokio::process::ChildStdout>,
    buf: Vec<u8>,
    _tree: Tree,
}

impl LineChild {
    fn spawn(mut cmd: Command) -> Option<Self> {
        cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        let mut tree = Tree::spawn(&mut cmd).ok()?;
        let stdin = tree.stdin.take()?;
        let stdout = BufReader::new(tree.stdout.take()?);
        Some(Self { stdin, stdout, buf: Vec::new(), _tree: tree })
    }

    async fn send(&mut self, message: &Value) -> Option<()> {
        self.stdin.write_all(format!("{message}\n").as_bytes()).await.ok()?;
        self.stdin.flush().await.ok()
    }

    async fn until<T>(&mut self, mut pick: impl FnMut(&Value) -> Option<T>) -> Option<T> {
        while let Some(line) = process::read_line_lossy(&mut self.stdout, &mut self.buf).await {
            if let Ok(value) = serde_json::from_str::<Value>(&line)
                && let Some(found) = pick(&value)
            {
                return Some(found);
            }
        }
        None
    }
}

/// O Claude Code lista os modelos da conta na resposta ao `initialize` do modo stream-json (o mesmo que a SDK usa).
async fn claude_models(exe: &Path, id: AgentId, workspace: &Path) -> (Vec<ModelOption>, Option<String>) {
    let ask = async {
        let mut cmd = command(exe, id);
        cmd.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]).current_dir(workspace);
        let mut child = LineChild::spawn(cmd)?;
        child.send(&json!({ "type": "control_request", "request_id": "opendoo-models", "request": { "subtype": "initialize" } })).await?;
        child
            .until(|v| {
                (v["type"] == "control_response")
                    .then(|| v.pointer("/response/response/models").or_else(|| v.pointer("/response/models")).cloned().unwrap_or(Value::Null))
            })
            .await
    };
    let Ok(Some(list)) = tokio::time::timeout(STATUS_TIMEOUT, ask).await else { return (Vec::new(), None) };
    let models: Vec<ModelOption> = list
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m["value"].as_str()?;
            Some(ModelOption { id: id.into(), name: m["displayName"].as_str().unwrap_or(id).into(), description: m["description"].as_str().map(Into::into) })
        })
        .collect();
    let default = models.iter().any(|m| m.id == "default").then(|| "default".to_owned());
    (models, default)
}

/// O Codex lista os modelos da conta pelo `model/list` do `codex app-server`.
async fn codex_models(exe: &Path, id: AgentId, workspace: &Path) -> (Vec<ModelOption>, Option<String>) {
    let ask = async {
        let mut cmd = command(exe, id);
        cmd.arg("app-server").current_dir(workspace);
        let mut child = LineChild::spawn(cmd)?;
        child
            .send(&json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "opendoo", "version": env!("CARGO_PKG_VERSION") } } }))
            .await?;
        child.until(|v| (v["id"] == 1).then_some(())).await?;
        child.send(&json!({ "method": "initialized" })).await?;
        let mut all = Vec::new();
        let mut cursor = Value::Null;
        for page in 2..8 {
            child.send(&json!({ "id": page, "method": "model/list", "params": { "cursor": cursor } })).await?;
            let result = child.until(|v| (v["id"] == page).then(|| v["result"].clone())).await?;
            all.extend(result["data"].as_array().cloned().unwrap_or_default());
            cursor = result["nextCursor"].clone();
            if cursor.is_null() {
                break;
            }
        }
        Some(all)
    };
    let Ok(Some(list)) = tokio::time::timeout(STATUS_TIMEOUT, ask).await else { return (Vec::new(), None) };
    let mut default = None;
    let models = list
        .iter()
        .filter(|m| m["hidden"] != true)
        .filter_map(|m| {
            let id = m["model"].as_str().or_else(|| m["id"].as_str())?;
            if m["isDefault"] == true {
                default = Some(id.to_owned());
            }
            Some(ModelOption { id: id.into(), name: m["displayName"].as_str().unwrap_or(id).into(), description: m["description"].as_str().map(Into::into) })
        })
        .collect();
    (models, default)
}

/// Uma janela de cota do plano, como o próprio agente informa.
#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UsageWindow {
    /// Os modelos que dividem esta cota, quando o plano separa (Antigravity; a semana por modelo do Claude).
    group: Option<String>,
    /// Duração da janela em minutos (300 = 5 horas, 10080 = semana). `None`: o agente não disse.
    minutes: Option<u64>,
    /// Quanto já foi usado, de 0 a 1.
    used: f64,
    /// Quando a janela zera, em segundos desde 1970 (Codex).
    resets_at: Option<i64>,
    /// Quando a janela zera, no texto do agente: ISO no Antigravity, "Dec 5, 12:29am" no fuso do computador no Claude Code.
    resets_text: Option<String>,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    /// `false`: este agente não informa o uso do plano.
    supported: bool,
    windows: Vec<UsageWindow>,
}

/// O uso do plano, perguntado ao próprio agente sem gastar nada: `/usage` do Claude Code (respondido sem chamar o
/// modelo), `account/rateLimits/read` do Codex e `agy usage --json` do Antigravity. Os outros não informam.
#[tauri::command]
pub async fn agent_usage(app: AppHandle, id: AgentId) -> Result<Usage, String> {
    let exe = find_executable(id).ok_or(not_installed())?;
    let windows = match id {
        AgentId::ClaudeCode => claude_usage(&exe, id, &workspace(&app).await?).await,
        AgentId::Codex => codex_usage(&exe, id, &workspace(&app).await?).await,
        AgentId::Antigravity => agy_usage(&exe, id).await,
        _ => return Ok(Usage::default()),
    };
    windows
        .map(|windows| Usage { supported: true, windows })
        .ok_or_else(|| tr!("The AI didn't report its usage.", "A IA não respondeu sobre o uso.", "La IA no informó su uso.").into())
}

fn not_installed() -> &'static str {
    tr!("This AI isn't installed on this computer.", "Esta IA não está instalada neste computador.", "Esta IA no está instalada en esta computadora.")
}

async fn claude_usage(exe: &Path, id: AgentId, workspace: &Path) -> Option<Vec<UsageWindow>> {
    let ask = async {
        let mut cmd = command(exe, id);
        cmd.args(["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]).current_dir(workspace);
        let mut child = LineChild::spawn(cmd)?;
        child.send(&json!({ "type": "control_request", "request_id": "opendoo-usage", "request": { "subtype": "initialize" } })).await?;
        child.until(|v| (v["type"] == "control_response").then_some(())).await?;
        child.send(&json!({ "type": "user", "message": { "role": "user", "content": "/usage" } })).await?;
        child.until(|v| (v["type"] == "result").then(|| v["result"].as_str().unwrap_or_default().to_owned())).await
    };
    let text = tokio::time::timeout(STATUS_TIMEOUT, ask).await.ok()??;
    Some(claude_usage_lines(&text))
}

/// "Current session: 5% used · resets Dec 5, 12:29am (America/Sao_Paulo)" vira uma janela; o resto do texto fica de fora.
fn claude_usage_lines(text: &str) -> Vec<UsageWindow> {
    text.lines()
        .filter_map(|line| {
            let (label, rest) = line.trim().split_once(": ")?;
            let (percent, rest) = rest.split_once("% used")?;
            let used = percent.trim().parse::<f64>().ok()? / 100.0;
            let resets_text = rest.split_once("resets ").map(|(_, r)| r.split(" (").next().unwrap_or(r).trim().to_owned());
            let (minutes, group) = match label {
                "Current session" => (Some(300), None),
                week if week.starts_with("Current week") => {
                    (Some(10080), week.split_once('(').map(|(_, g)| g.trim_end_matches(')').to_owned()).filter(|g| g != "all models"))
                }
                other => (None, Some(other.to_owned())),
            };
            Some(UsageWindow { group, minutes, used, resets_at: None, resets_text })
        })
        .collect()
}

async fn codex_usage(exe: &Path, id: AgentId, workspace: &Path) -> Option<Vec<UsageWindow>> {
    let ask = async {
        let mut cmd = command(exe, id);
        cmd.arg("app-server").current_dir(workspace);
        let mut child = LineChild::spawn(cmd)?;
        child
            .send(&json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "opendoo", "version": env!("CARGO_PKG_VERSION") } } }))
            .await?;
        child.until(|v| (v["id"] == 1).then_some(())).await?;
        child.send(&json!({ "method": "initialized" })).await?;
        child.send(&json!({ "id": 2, "method": "account/rateLimits/read" })).await?;
        child.until(|v| (v["id"] == 2).then(|| v["result"].clone())).await
    };
    let result = tokio::time::timeout(STATUS_TIMEOUT, ask).await.ok()??;
    Some(codex_windows(&result))
}

fn codex_windows(result: &Value) -> Vec<UsageWindow> {
    ["primary", "secondary"]
        .iter()
        .filter_map(|key| {
            let window = &result["rateLimits"][*key];
            let used = window["usedPercent"].as_f64()? / 100.0;
            Some(UsageWindow { group: None, minutes: window["windowDurationMins"].as_u64(), used, resets_at: window["resetsAt"].as_i64(), resets_text: None })
        })
        .collect()
}

async fn agy_usage(exe: &Path, id: AgentId) -> Option<Vec<UsageWindow>> {
    let mut cmd = command(exe, id);
    cmd.args(["usage", "--json"]);
    let out = process::output(&mut cmd, STATUS_TIMEOUT).await?;
    Some(agy_windows(&serde_json::from_slice(&out.stdout).ok()?))
}

fn agy_windows(value: &Value) -> Vec<UsageWindow> {
    let never = |b: &Value| b["reset_time"].as_str().is_none_or(|t| t.starts_with("1970"));
    let mut windows = Vec::new();
    for group in value.pointer("/command/data/groups").and_then(Value::as_array).into_iter().flatten() {
        let buckets = group["buckets"].as_array().map(Vec::as_slice).unwrap_or_default();
        // Um grupo cheio que nunca zerou (o relógio em 1970) não entra no plano ou nunca foi usado: fica de fora.
        if buckets.iter().all(|b| never(b) && b["remaining_fraction"].as_f64() == Some(1.0)) {
            continue;
        }
        for bucket in buckets {
            let Some(remaining) = bucket["remaining_fraction"].as_f64() else { continue };
            let minutes = match bucket["window"].as_str() {
                Some("5h") => Some(300),
                Some("weekly") => Some(10080),
                _ => None,
            };
            let resets_text = (!never(bucket)).then(|| bucket["reset_time"].as_str().map(str::to_owned)).flatten();
            windows.push(UsageWindow {
                group: group["name"].as_str().map(str::to_owned),
                minutes,
                used: (1.0 - remaining).clamp(0.0, 1.0),
                resets_at: None,
                resets_text,
            });
        }
    }
    windows
}

/// Um id de modelo vai como argumento de linha de comando e dentro de `-c model="..."`: só caracteres comuns de id, e
/// começando com letra ou número (`--algo` viraria uma opção do CLI).
fn valid_model(model: &str) -> bool {
    model.len() <= 120
        && model.starts_with(|c: char| c.is_ascii_alphanumeric())
        && model.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':' | '/' | '[' | ']' | '@'))
}

/// O id de sessão do Claude Code e do Codex também vai como argumento (`--resume <id>`, `exec resume <id>`): letras,
/// números e `-`, nunca no começo. Sem isso, uma "sessão" como `--dangerously-skip-permissions` desligaria as
/// confirmações.
fn valid_session(id: &str) -> bool {
    id.len() <= 128 && id.starts_with(|c: char| c.is_ascii_alphanumeric()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum SignInEvent {
    /// O endereço de login que o CLI mostrou, para o caso de o navegador não abrir sozinho.
    Url { url: String },
}

#[tauri::command]
pub async fn agent_sign_in(app: AppHandle, hub: State<'_, AgentHub>, id: AgentId, api: Option<bool>, on_event: Channel<SignInEvent>) -> Result<(), String> {
    let exe = find_executable(id).ok_or(tr!(
        "The program isn't installed on this computer.",
        "O programa não está instalado neste computador.",
        "El programa no está instalado en esta computadora."
    ))?;
    let cancel = Arc::new(Notify::new());
    if let Ok(mut map) = hub.sign_ins.lock()
        && let Some(previous) = map.insert(id, cancel.clone())
    {
        previous.notify_one();
    }
    let spec = spec(id);
    let result = match spec.sign_in {
        _ if api == Some(true) => match spec.api_sign_in {
            Some(args) => sign_in_command(&exe, id, args, &on_event, &cancel).await,
            None => Err(tr!(
                "This AI has no sign-in with an API account.",
                "Esta IA não tem login com conta da API.",
                "Esta IA no tiene inicio de sesión con cuenta de API."
            )
            .to_owned()),
        },
        SignIn::External => Err(tr!(
            "This AI doesn't need to sign in through OpenDoo.",
            "Esta IA não precisa de login no OpenDoo.",
            "Esta IA no necesita iniciar sesión en OpenDoo."
        )
        .to_owned()),
        SignIn::Command(args) => sign_in_command(&exe, id, args, &on_event, &cancel).await,
        SignIn::Acp(method) => sign_in_acp(&exe, id, method, &workspace(&app).await?, &cancel).await,
    };
    if let Ok(mut map) = hub.sign_ins.lock()
        && map.get(&id).is_some_and(|c| Arc::ptr_eq(c, &cancel))
    {
        map.remove(&id);
    }
    result
}

#[tauri::command]
pub async fn agent_sign_in_cancel(hub: State<'_, AgentHub>, id: AgentId) -> Result<(), String> {
    if let Some(cancel) = hub.sign_ins.lock().ok().and_then(|mut m| m.remove(&id)) {
        cancel.notify_one();
    }
    Ok(())
}

async fn sign_in_command(exe: &Path, id: AgentId, args: &[&str], on_event: &Channel<SignInEvent>, cancel: &Notify) -> Result<(), String> {
    let mut cmd = command(exe, id);
    cmd.args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = Tree::spawn(&mut cmd).map_err(|e| {
        tr!(format!("Couldn't open the sign-in: {e}"), format!("Não consegui abrir o login: {e}"), format!("No pude abrir el inicio de sesión: {e}"))
    })?;
    let output = Arc::new(Mutex::new(String::new()));
    if let Some(stdout) = child.stdout.take() {
        watch_sign_in(stdout, output.clone(), on_event.clone());
    }
    if let Some(stderr) = child.stderr.take() {
        watch_sign_in(stderr, output.clone(), on_event.clone());
    }
    tokio::select! {
        status = tokio::time::timeout(SIGN_IN_TIMEOUT, child.wait()) => match status {
            Ok(Ok(s)) if s.success() => Ok(()),
            Ok(Ok(_)) => {
                let text = output.lock().map(|o| o.clone()).unwrap_or_default();
                Err(last_lines(&text).unwrap_or_else(|| tr!("The sign-in didn't finish.", "O login não terminou.", "El inicio de sesión no terminó.").into()))
            }
            Ok(Err(e)) => Err(e.to_string()),
            Err(_) => Err(tr!(
                "The sign-in took more than 10 minutes and was canceled.",
                "O login passou de 10 minutos e foi cancelado.",
                "El inicio de sesión superó los 10 minutos y se canceló."
            )
            .into()),
        },
        _ = cancel.notified() => Err("cancelado".into()),
    }
}

/// Junta a saída do login e manda para a tela o primeiro endereço que aparecer.
fn watch_sign_in(pipe: impl AsyncRead + Unpin + Send + 'static, output: Arc<Mutex<String>>, on_event: Channel<SignInEvent>) {
    tokio::spawn(async move {
        let mut reader = BufReader::new(pipe);
        let mut buf = Vec::new();
        let mut sent = false;
        while let Some(line) = process::read_line_lossy(&mut reader, &mut buf).await {
            if !sent && let Some(url) = first_url(&line) {
                sent = true;
                let _ = on_event.send(SignInEvent::Url { url });
            }
            if let Ok(mut out) = output.lock() {
                out.push_str(&line);
                out.push('\n');
            }
        }
    });
}

async fn sign_in_acp(exe: &Path, id: AgentId, method: &str, workspace: &Path, cancel: &Notify) -> Result<(), String> {
    let (rpc, mut incoming, _tree) = Acp::spawn(exe, id, workspace)?;
    tokio::spawn(async move { while incoming.recv().await.is_some() {} });
    let init = rpc.request("initialize", initialize_params(), Duration::from_secs(40)).await.map_err(|e| rpc.text(e))?;
    let offered = init["authMethods"].as_array().is_some_and(|m| m.iter().any(|x| x["id"] == method));
    if !offered {
        return Err(tr!(
            "This version of the program doesn't offer sign-in through the browser. Update the program and try again.",
            "Esta versão do programa não oferece o login pelo navegador. Atualize o programa e tente de novo.",
            "Esta versión del programa no ofrece el inicio de sesión desde el navegador. Actualiza el programa e inténtalo de nuevo."
        )
        .into());
    }
    tokio::select! {
        r = rpc.request("authenticate", json!({ "methodId": method }), SIGN_IN_TIMEOUT) => r.map(|_| ()).map_err(|e| rpc.text(e)),
        _ = cancel.notified() => Err("cancelado".into()),
    }
}

/// Abre um endereço no navegador padrão: a página de instalação de um agente, ou o login que o CLI mostrou. Só
/// `https`, e sem passar pelo shell.
#[tauri::command]
pub async fn open_link(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(&url).map_err(|_| tr!("Invalid address.", "Endereço inválido.", "Dirección no válida.").to_owned())?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(tr!("I only open https addresses.", "Só abro endereços https.", "Solo abro direcciones https.").into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let windir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        std::process::Command::new(std::path::Path::new(&windir).join(r"System32\rundll32.exe"))
            .args(["url.dll,FileProtocolHandler", parsed.as_str()])
            .creation_flags(process::NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    std::process::Command::new("open").arg(parsed.as_str()).spawn().map_err(|e| e.to_string())?;
    #[cfg(all(unix, not(target_os = "macos")))]
    std::process::Command::new("xdg-open").arg(parsed.as_str()).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- Execução ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    run_id: String,
    agent: AgentId,
    prompt: String,
    /// A sessão do agente a continuar (mensagem de acompanhamento ou volta depois de uma confirmação).
    session: Option<String>,
    /// MCPs do catálogo do OpenDoo entregues ao agente nesta execução.
    #[serde(default)]
    mcps: Vec<McpSpec>,
    /// Claude Code: ferramentas liberadas (`--allowedTools`), as de leitura dos MCPs e as que a pessoa permitiu.
    #[serde(default)]
    grant: Vec<String>,
    /// Codex: a pessoa confirmou as mudanças, e as ferramentas de escrita dos MCPs ficam ligadas. O sandbox dos
    /// comandos continua só de leitura.
    #[serde(default)]
    elevated: bool,
    /// O modelo escolhido no OpenDoo. `None`: o padrão do próprio agente.
    #[serde(default)]
    model: Option<String>,
}

impl RunRequest {
    fn model(&self) -> Option<&str> {
        self.model.as_deref().filter(|m| valid_model(m))
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum AgentEvent {
    Session {
        id: String,
    },
    Text {
        text: String,
    },
    Thought {
        text: String,
    },
    /// Uma ferramenta começou (`running`) ou terminou (`done`/`failed`). O `id` liga as duas.
    Tool {
        id: String,
        title: String,
        kind: String,
        status: String,
        detail: Option<String>,
    },
    /// O agente pede permissão. A resposta volta por `agent_permission` com o mesmo `request`.
    Permission {
        request: u64,
        title: String,
        kind: String,
        detail: Option<String>,
    },
    /// O Claude Code recusou uma ferramenta por falta de permissão.
    Denied {
        tool: String,
        detail: String,
    },
    /// Quanto da janela de uso do plano já foi usado (Claude: 5 horas e 7 dias), de 0 a 1.
    Limits {
        five_hour: Option<f64>,
        seven_day: Option<f64>,
    },
    Notice {
        text: String,
    },
}

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RunOutcome {
    session: Option<String>,
    /// O texto final, quando o agente o entrega inteiro no fim (vale se nada veio aos pedaços).
    text: String,
    error: Option<String>,
    cancelled: bool,
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cost_usd: Option<f64>,
    ms: u64,
}

/// Uma execução em andamento. Os processos dela pertencem a quem a roda (`run_*`) e morrem quando ele termina.
struct RunCtl {
    /// Vira `true` com `agent_cancel`. Um `watch`, e não um `Notify`: quem começa a esperar depois do cancelamento
    /// também vê.
    cancel: watch::Sender<bool>,
    permissions: Mutex<HashMap<u64, oneshot::Sender<bool>>>,
    next_permission: AtomicU64,
}

impl RunCtl {
    fn new() -> Self {
        Self { cancel: watch::Sender::new(false), permissions: Mutex::default(), next_permission: AtomicU64::new(1) }
    }

    fn is_cancelled(&self) -> bool {
        *self.cancel.borrow()
    }

    /// Termina quando a execução é cancelada (na hora, se já foi).
    async fn cancelled(&self) {
        let _ = self.cancel.subscribe().wait_for(|c| *c).await;
    }

    /// Marca como cancelada, acorda quem espera e recusa os pedidos de permissão pendentes. O processo é encerrado por
    /// quem roda a execução, depois de dar ao agente a chance de parar sozinho (ACP `session/cancel`).
    fn stop(&self) {
        self.cancel.send_replace(true);
        if let Ok(mut pending) = self.permissions.lock() {
            for (_, tx) in pending.drain() {
                let _ = tx.send(false);
            }
        }
    }
}

#[derive(Default)]
pub struct AgentHub {
    runs: Mutex<HashMap<String, Arc<RunCtl>>>,
    sign_ins: Mutex<HashMap<AgentId, Arc<Notify>>>,
}

#[tauri::command]
pub async fn agent_run(app: AppHandle, hub: State<'_, AgentHub>, request: RunRequest, on_event: Channel<AgentEvent>) -> Result<RunOutcome, String> {
    let exe = find_executable(request.agent).ok_or(not_installed())?;
    let workspace = workspace(&app).await?;
    let servers = mcp_servers(&app, &request.mcps).await?;
    let ctl = Arc::new(RunCtl::new());
    if let Ok(mut runs) = hub.runs.lock()
        && let Some(previous) = runs.insert(request.run_id.clone(), ctl.clone())
    {
        previous.stop();
    }
    let started = Instant::now();
    let emit = |e: AgentEvent| {
        let _ = on_event.send(e);
    };
    let work = async {
        match spec(request.agent).protocol {
            Protocol::Acp => run_acp(&exe, &request, &workspace, &servers, &ctl, &emit).await,
            Protocol::Claude => run_claude(&exe, &request, &workspace, &servers, &ctl, &emit).await,
            Protocol::Codex => run_codex(&exe, &request, &workspace, &servers, &ctl, &emit).await,
        }
    };
    let mut outcome = tokio::select! {
        result = tokio::time::timeout(RUN_TIMEOUT, work) => match result {
            Ok(Ok(o)) => o,
            Ok(Err(e)) => RunOutcome { error: Some(e), ..Default::default() },
            Err(_) => RunOutcome {
                error: Some(
                    tr!(
                        "The AI ran for more than an hour without finishing and was stopped.",
                        "A IA passou de uma hora sem terminar e foi encerrada.",
                        "La IA pasó más de una hora sin terminar y se detuvo."
                    )
                    .into(),
                ),
                ..Default::default()
            },
        },
        _ = async { ctl.cancelled().await; tokio::time::sleep(CANCEL_DEADLINE).await } => {
            RunOutcome { session: request.session.clone(), ..Default::default() }
        }
    };
    outcome.cancelled = ctl.is_cancelled();
    if outcome.cancelled {
        outcome.error = None;
    }
    outcome.ms = started.elapsed().as_millis() as u64;
    if let Ok(mut runs) = hub.runs.lock()
        && runs.get(&request.run_id).is_some_and(|c| Arc::ptr_eq(c, &ctl))
    {
        runs.remove(&request.run_id);
    }
    Ok(outcome)
}

#[tauri::command]
pub async fn agent_permission(hub: State<'_, AgentHub>, run_id: String, request: u64, allow: bool) -> Result<(), String> {
    let ctl = hub.runs.lock().ok().and_then(|r| r.get(&run_id).cloned()).ok_or(tr!(
        "This run has already finished.",
        "Esta execução já terminou.",
        "Esta ejecución ya terminó."
    ))?;
    let sender = ctl.permissions.lock().ok().and_then(|mut p| p.remove(&request)).ok_or(tr!(
        "This request has already been answered.",
        "Este pedido já foi respondido.",
        "Esta solicitud ya fue respondida."
    ))?;
    let _ = sender.send(allow);
    Ok(())
}

#[tauri::command]
pub async fn agent_cancel(hub: State<'_, AgentHub>, run_id: String) -> Result<(), String> {
    if let Some(ctl) = hub.runs.lock().ok().and_then(|r| r.get(&run_id).cloned()) {
        ctl.stop();
    }
    Ok(())
}

async fn workspace(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("agent").join("workspace");
    tokio::fs::create_dir_all(&dir).await.map_err(|e| {
        let dir = dir.display();
        tr!(format!("Couldn't create {dir}: {e}"), format!("Não consegui criar {dir}: {e}"), format!("No pude crear {dir}: {e}"))
    })?;
    Ok(dir)
}

/// Um MCP do catálogo como o agente vai rodá-lo. Os de pacote, no Windows, pelo próprio OpenDoo com `--npx` (e não
/// `cmd /c npx`, que interpretaria `&` e `%` dos caminhos); os embutidos, pelo próprio OpenDoo com `--mcp <grupo>`.
struct Server {
    id: String,
    command: String,
    args: Vec<String>,
    env: Vec<(String, String)>,
    /// O grupo, nos MCPs embutidos.
    builtin: Option<String>,
}

async fn mcp_servers(app: &AppHandle, specs: &[McpSpec]) -> Result<Vec<Server>, String> {
    let mut servers = Vec::new();
    for spec in specs {
        let package = match spec.launch().map_err(|e| format!("{e} (MCP {})", spec.id))? {
            mcp::Launch::Package { package, .. } => package,
            mcp::Launch::Builtin { group } => {
                let (exe, args) = mcp::builtin_command(group, &spec.args)?;
                let env = spec.env.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
                servers.push(Server { id: spec.id.clone(), command: exe.display().to_string(), args, env, builtin: Some(group.to_owned()) });
                continue;
            }
        };
        let (cache, data, _) = mcp::dirs(app, &spec.id).await?;
        let folders = mcp::Folders::of(app, data);
        let (command, args) = mcp::npx_command(package, spec.args.iter().map(|a| mcp::expand(a, &folders)))?;
        let mut env: Vec<(String, String)> = spec.env.iter().map(|(k, v)| (k.clone(), mcp::expand(v, &folders))).collect();
        env.push(("npm_config_cache".into(), cache.display().to_string()));
        env.push(("npm_config_update_notifier".into(), "false".into()));
        env.push(("npm_config_yes".into(), "true".into()));
        servers.push(Server { id: spec.id.clone(), command, args, env, builtin: None });
    }
    Ok(servers)
}

// ---------- ACP ----------

fn initialize_params() -> Value {
    json!({
        "protocolVersion": 1,
        "clientCapabilities": { "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false },
        "clientInfo": { "name": "opendoo", "title": "OpenDoo", "version": env!("CARGO_PKG_VERSION") },
    })
}

/// O que passa sem perguntar: pensar, e ler ou procurar fora dos lugares privados. Abrir um endereço (`fetch`) sempre
/// pergunta, porque a URL pode levar para fora o que a IA leu; um texto injetado numa página ou arquivo poderia mandar
/// ler `~\.ssh` e enviar. O resto (comandos, mudanças em arquivos) também pergunta.
fn acp_passes_alone(kind: &str, call: &Value) -> bool {
    match kind {
        "think" => true,
        "read" | "search" => !touches_private(call),
        _ => false,
    }
}

/// Algum caminho do pedido (os `locations`, qualquer texto do `rawInput` ou o título) aponta para um lugar privado.
fn touches_private(call: &Value) -> bool {
    fn walk<'a>(v: &'a Value, out: &mut Vec<&'a str>, depth: usize) {
        if depth > 6 || out.len() > 200 {
            return;
        }
        match v {
            Value::String(s) => out.push(s),
            Value::Array(items) => items.iter().for_each(|i| walk(i, out, depth + 1)),
            Value::Object(map) => map.values().for_each(|i| walk(i, out, depth + 1)),
            _ => {}
        }
    }
    let mut texts = Vec::new();
    walk(&call["locations"], &mut texts, 0);
    walk(&call["rawInput"], &mut texts, 0);
    walk(&call["title"], &mut texts, 0);
    texts.into_iter().any(is_private_path)
}

/// Pastas e arquivos com chaves, senhas e sessões: SSH, nuvem, GPG, Docker, `.env`, certificados, cofres de senha e os
/// dados dos navegadores e do Windows.
fn is_private_path(text: &str) -> bool {
    const DIRS: &[&str] = &[".ssh", ".aws", ".gnupg", ".azure", ".kube", ".password-store", ".1password", "keepass", "keepassxc", "bitwarden", "1password"];
    const FILES: &[&str] =
        &[".netrc", "_netrc", ".git-credentials", ".npmrc", ".pypirc", ".pgpass", "credentials", "credentials.json", ".credentials.json", "auth.json"];
    const EXTENSIONS: &[&str] = &[".pem", ".key", ".pfx", ".p12", ".ppk", ".kdbx", ".keychain", ".gpg", ".asc"];
    const KEY_FILES: &[&str] = &["id_rsa", "id_ed25519", "id_ecdsa", "id_dsa"];
    const PLACES: &[&str] = &[
        ".docker/config.json",
        ".config/gcloud",
        ".config/gh",
        "google/chrome/user data",
        "microsoft/edge/user data",
        "bravesoftware/brave-browser",
        "chromium/user data",
        "vivaldi/user data",
        "opera software",
        "mozilla/firefox",
        "thunderbird/profiles",
        "microsoft/credentials",
        "microsoft/protect",
        "microsoft/vault",
        "github cli",
    ];
    let lower = text.to_lowercase().replace('\\', "/");
    if PLACES.iter().any(|p| lower.contains(p)) {
        return true;
    }
    lower.split(['/', ' ', '"', '\'', '\t', '\n', '\r', ',', ';', '=', ':', '(', ')', '[', ']', '{', '}', '<', '>', '|']).any(|part| {
        let part = part.trim_matches(['*', '?']);
        DIRS.contains(&part)
            || FILES.contains(&part)
            || part == ".env"
            || part.starts_with(".env.")
            || EXTENSIONS.iter().any(|e| part.ends_with(e))
            || KEY_FILES.iter().any(|k| part.starts_with(k))
    })
}

async fn run_acp(exe: &Path, req: &RunRequest, workspace: &Path, servers: &[Server], ctl: &RunCtl, emit: &impl Fn(AgentEvent)) -> Result<RunOutcome, String> {
    let (rpc, mut incoming, _tree) = Acp::spawn(exe, req.agent, workspace)?;
    let mcp_servers: Vec<Value> = servers
        .iter()
        .map(|s| json!({ "name": s.id, "command": s.command, "args": s.args, "env": s.env.iter().map(|(k, v)| json!({ "name": k, "value": v })).collect::<Vec<_>>() }))
        .collect();

    let init = rpc.request("initialize", initialize_params(), Duration::from_secs(60)).await.map_err(|e| rpc.text(e))?;
    let (session, opened) = open_session(&rpc, &init, req.session.as_deref(), workspace, &mcp_servers, &mut incoming, emit).await?;
    emit(AgentEvent::Session { id: session.clone() });
    if let Some(model) = req.model() {
        choose_acp_model(&rpc, &session, &opened, model, emit).await;
    }

    let prompt = rpc.request("session/prompt", json!({ "sessionId": session, "prompt": [{ "type": "text", "text": req.prompt }] }), RUN_TIMEOUT);
    tokio::pin!(prompt);
    // Armado no cancelamento: depois do prazo a execução acaba, e o processo é encerrado junto com `_tree`.
    let grace = tokio::time::sleep(Duration::ZERO);
    tokio::pin!(grace);
    let mut outcome = RunOutcome { session: Some(session.clone()), ..Default::default() };
    let mut cancel_sent = false;
    loop {
        tokio::select! {
            result = &mut prompt => {
                match result {
                    Ok(v) => {
                        outcome.input_tokens = v.pointer("/usage/inputTokens").and_then(Value::as_u64);
                        outcome.output_tokens = v.pointer("/usage/outputTokens").and_then(Value::as_u64);
                        if v["stopReason"] == "refusal" {
                            outcome.error = Some(tr!("The AI refused the task.", "A IA recusou a tarefa.", "La IA rechazó la tarea.").into());
                        }
                    }
                    Err(e) if !ctl.is_cancelled() => outcome.error = Some(rpc.error(e)),
                    Err(_) => {}
                }
                break;
            }
            message = incoming.recv() => {
                let Some(message) = message else {
                    if !ctl.is_cancelled() {
                        outcome.error = Some(rpc.dead_message());
                    }
                    break;
                };
                handle_acp_message(&rpc, message, &session, ctl, emit).await;
            }
            _ = ctl.cancelled(), if !cancel_sent => {
                cancel_sent = true;
                let _ = rpc.notify("session/cancel", json!({ "sessionId": session })).await;
                grace.as_mut().reset(tokio::time::Instant::now() + ACP_CANCEL_GRACE);
            }
            _ = &mut grace, if cancel_sent => break,
        }
    }
    Ok(outcome)
}

/// Abre (ou retoma) a sessão. Devolve o id e a resposta, que traz os modelos e as opções da sessão.
async fn open_session(
    rpc: &Acp,
    init: &Value,
    previous: Option<&str>,
    workspace: &Path,
    servers: &[Value],
    incoming: &mut mpsc::UnboundedReceiver<Incoming>,
    emit: &impl Fn(AgentEvent),
) -> Result<(String, Value), String> {
    let caps = &init["agentCapabilities"];
    if let Some(id) = previous {
        let params = json!({ "sessionId": id, "cwd": workspace, "mcpServers": servers });
        let resumed = if caps.pointer("/sessionCapabilities/resume").is_some() {
            Some(rpc.request("session/resume", params, Duration::from_secs(120)).await)
        } else if caps["loadSession"].as_bool().unwrap_or(false) {
            let loaded = rpc.request("session/load", params, Duration::from_secs(120)).await;
            discard_replay(rpc, incoming).await;
            Some(loaded)
        } else {
            None
        };
        match resumed {
            Some(Ok(response)) => return Ok((id.to_owned(), response)),
            _ => emit(AgentEvent::Notice {
                text: tr!(
                    "Couldn't continue the previous conversation; the AI started a new one.",
                    "Não deu para continuar a conversa anterior; a IA começou uma nova.",
                    "No se pudo continuar la conversación anterior; la IA empezó una nueva."
                )
                .into(),
            }),
        }
    }
    let created = rpc.request("session/new", json!({ "cwd": workspace, "mcpServers": servers }), Duration::from_secs(120)).await.map_err(|e| rpc.error(e))?;
    let id = created["sessionId"].as_str().map(str::to_owned).ok_or(tr!(
        "The AI didn't open the conversation.",
        "A IA não abriu a conversa.",
        "La IA no abrió la conversación."
    ))?;
    Ok((id, created))
}

/// Ao carregar uma sessão, o agente repete a conversa inteira como notificações e só depois responde ao
/// `session/load`. O que já está no canal é essa repetição, que não pode voltar à tela.
async fn discard_replay(rpc: &Acp, incoming: &mut mpsc::UnboundedReceiver<Incoming>) {
    while let Ok(message) = incoming.try_recv() {
        if let Incoming::Request { id, .. } = message {
            let _ = rpc
                .respond_error(
                    id,
                    -32603,
                    tr!("OpenDoo was still opening the session.", "O OpenDoo ainda estava abrindo a sessão.", "OpenDoo todavía estaba abriendo la sesión."),
                )
                .await;
        }
    }
}

/// Troca o modelo da sessão: pela lista de modelos do ACP (`session/set_model`) ou pela opção de configuração da
/// categoria `model` (`session/set_config_option`). Se o agente não aceitar, segue com o padrão dele e avisa.
async fn choose_acp_model(rpc: &Rpc, session: &str, opened: &Value, model: &str, emit: &impl Fn(AgentEvent)) {
    if opened.pointer("/models/currentModelId").and_then(Value::as_str) == Some(model) {
        return;
    }
    let listed = opened.pointer("/models/availableModels").and_then(Value::as_array).is_some_and(|l| l.iter().any(|m| m["modelId"] == model));
    let option = model_config_option(opened).filter(|o| o["options"].as_array().is_some_and(|l| l.iter().any(|x| x["value"] == model)));
    let result = match (listed, option) {
        (false, Some(option)) => {
            rpc.request("session/set_config_option", json!({ "sessionId": session, "configId": option["id"], "value": model }), Duration::from_secs(30)).await
        }
        // Na lista, ou sem informação (uma sessão retomada nem sempre manda os modelos): tenta o caminho padrão.
        _ => rpc.request("session/set_model", json!({ "sessionId": session, "modelId": model }), Duration::from_secs(30)).await,
    };
    if result.is_err() {
        emit(AgentEvent::Notice {
            text: tr!(
                "The AI didn't accept the chosen model and used the default one.",
                "A IA não aceitou o modelo escolhido e usou o padrão.",
                "La IA no aceptó el modelo elegido y usó el predeterminado."
            )
            .into(),
        });
    }
}

async fn handle_acp_message(rpc: &Acp, message: Incoming, session: &str, ctl: &RunCtl, emit: &impl Fn(AgentEvent)) {
    match message {
        Incoming::Notification { method, params } if method == "session/update" => {
            if params["sessionId"].as_str().is_some_and(|s| s != session) {
                return;
            }
            let u = &params["update"];
            match u["sessionUpdate"].as_str().unwrap_or_default() {
                "agent_message_chunk" => {
                    if let Some(text) = u.pointer("/content/text").and_then(Value::as_str) {
                        emit(AgentEvent::Text { text: text.to_owned() });
                    }
                }
                "agent_thought_chunk" => {
                    if let Some(text) = u.pointer("/content/text").and_then(Value::as_str) {
                        emit(AgentEvent::Thought { text: text.to_owned() });
                    }
                }
                "tool_call" => emit(AgentEvent::Tool {
                    id: u["toolCallId"].as_str().unwrap_or_default().to_owned(),
                    title: acp_title(u),
                    kind: u["kind"].as_str().unwrap_or("other").to_owned(),
                    status: "running".into(),
                    detail: None,
                }),
                "tool_call_update" => {
                    let status = match u["status"].as_str() {
                        Some("completed") => "done",
                        Some("failed") => "failed",
                        _ => return,
                    };
                    emit(AgentEvent::Tool {
                        id: u["toolCallId"].as_str().unwrap_or_default().to_owned(),
                        title: acp_title(u),
                        kind: u["kind"].as_str().unwrap_or("other").to_owned(),
                        status: status.into(),
                        detail: (status == "failed").then(|| clip(&text_of(&u["rawOutput"]), 300)),
                    });
                }
                _ => {}
            }
        }
        Incoming::Notification { .. } => {}
        Incoming::Request { id, method, params } => {
            if method != "session/request_permission" {
                let _ = rpc
                    .respond_error(
                        id,
                        -32601,
                        tr!(
                            "OpenDoo doesn't offer this feature to the AI.",
                            "O OpenDoo não oferece este recurso à IA.",
                            "OpenDoo no ofrece esta función a la IA."
                        ),
                    )
                    .await;
                return;
            }
            let call = &params["toolCall"];
            let kind = call["kind"].as_str().unwrap_or("other").to_owned();
            let options = params["options"].as_array().cloned().unwrap_or_default();
            let pick = |prefix: &str| {
                options.iter().find(|o| o["kind"].as_str().is_some_and(|k| k.starts_with(prefix))).and_then(|o| o["optionId"].as_str()).map(str::to_owned)
            };
            let allowed = acp_passes_alone(&kind, call) || ask_permission(ctl, acp_title(call), kind, acp_detail(call), emit).await;
            let outcome = if ctl.is_cancelled() {
                json!({ "outcome": "cancelled" })
            } else {
                match pick(if allowed { "allow_once" } else { "reject_once" }).or_else(|| pick(if allowed { "allow" } else { "reject" })) {
                    Some(option) => json!({ "outcome": "selected", "optionId": option }),
                    None => json!({ "outcome": "cancelled" }),
                }
            };
            let _ = rpc.respond(id, json!({ "outcome": outcome })).await;
        }
    }
}

async fn ask_permission(ctl: &RunCtl, title: String, kind: String, detail: Option<String>, emit: &impl Fn(AgentEvent)) -> bool {
    let request = ctl.next_permission.fetch_add(1, Ordering::SeqCst);
    let (tx, rx) = oneshot::channel();
    {
        // Conferido com a lista travada: `stop` marca antes de esvaziar a lista, então um pedido nunca entra depois
        // do cancelamento (ficaria esperando até o fim do prazo da execução).
        let Ok(mut pending) = ctl.permissions.lock() else { return false };
        if ctl.is_cancelled() {
            return false;
        }
        pending.insert(request, tx);
    }
    emit(AgentEvent::Permission { request, title, kind, detail });
    rx.await.unwrap_or(false)
}

/// Um título curto para a ferramenta: o que o agente descreveu, ou o comando, ou o arquivo.
fn acp_title(call: &Value) -> String {
    let raw = &call["rawInput"];
    for candidate in [raw["toolSummary"].as_str(), call["title"].as_str(), raw["CommandLine"].as_str(), raw["command"].as_str()] {
        if let Some(text) = candidate.map(str::trim).filter(|t| !t.is_empty()) {
            return clip(text, 140);
        }
    }
    call["name"].as_str().unwrap_or(tool_word()).to_owned()
}

fn tool_word() -> &'static str {
    tr!("Tool", "Ferramenta", "Herramienta")
}

fn reading_word() -> &'static str {
    tr!("Reading", "Lendo", "Leyendo")
}

fn editing_word() -> &'static str {
    tr!("Editing", "Alterando", "Modificando")
}

fn searching_web_word() -> &'static str {
    tr!("Searching", "Pesquisando", "Buscando")
}

fn acp_detail(call: &Value) -> Option<String> {
    let raw = &call["rawInput"];
    let command = raw["CommandLine"].as_str().or_else(|| raw["command"].as_str()).map(str::to_owned);
    let paths: Vec<&str> = call["locations"].as_array().map(|l| l.iter().filter_map(|x| x["path"].as_str()).collect()).unwrap_or_default();
    let path = raw["Path"].as_str().or_else(|| raw["path"].as_str()).or_else(|| raw["file_path"].as_str());
    command.or_else(|| (!paths.is_empty()).then(|| paths.join("\n"))).or_else(|| path.map(str::to_owned)).map(|d| clip(&d, 600))
}

// ---------- Claude Code ----------

async fn run_claude(
    exe: &Path,
    req: &RunRequest,
    workspace: &Path,
    servers: &[Server],
    ctl: &RunCtl,
    emit: &impl Fn(AgentEvent),
) -> Result<RunOutcome, String> {
    // `_config` é apagado quando a execução acaba de qualquer jeito (erro, cancelamento, prazo): tem as variáveis dos MCPs.
    let (mut cmd, _config) = claude_command(exe, req, workspace, servers).await?;
    let mut child = Tree::spawn(&mut cmd).map_err(|e| {
        tr!(format!("Couldn't open Claude Code: {e}"), format!("Não consegui abrir o Claude Code: {e}"), format!("No pude abrir Claude Code: {e}"))
    })?;
    let stderr = StderrTail::collect(&mut child);
    write_prompt(&mut child, &req.prompt).await;
    let mut stdout = BufReader::new(child.stdout.take().ok_or("sem stdout")?);
    let mut buf = Vec::new();
    let mut stream = ClaudeStream { outcome: RunOutcome { session: req.session.clone(), ..Default::default() }, announced: false, tools: HashMap::new() };
    loop {
        let line = tokio::select! {
            line = process::read_line_lossy(&mut stdout, &mut buf) => line,
            _ = ctl.cancelled() => break,
        };
        let Some(line) = line else { break };
        if let Ok(v) = serde_json::from_str::<Value>(&line) {
            stream.handle(&v, emit);
        }
    }
    let mut outcome = stream.outcome;
    let exited_ok = finish(&mut child, ctl).await;
    if outcome.text.is_empty() && outcome.error.is_none() && !ctl.is_cancelled() && !exited_ok {
        outcome.error = Some(tail_summary(&stderr).unwrap_or_else(|| {
            tr!("Claude Code closed without responding.", "O Claude Code fechou sem responder.", "Claude Code se cerró sin responder.").into()
        }));
    }
    Ok(outcome)
}

/// O `claude -p` desta execução e, com MCPs, o arquivo de configuração deles (apagado quando sai de escopo).
async fn claude_command(exe: &Path, req: &RunRequest, workspace: &Path, servers: &[Server]) -> Result<(Command, Option<TempFile>), String> {
    let mut cmd = command(exe, req.agent);
    cmd.args(["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--permission-mode", "default"]);
    if let Some(session) = &req.session {
        if !valid_session(session) {
            return Err(tr!("Invalid session.", "Sessão inválida.", "Sesión no válida.").into());
        }
        cmd.args(["--resume", session]);
    }
    if let Some(model) = req.model() {
        cmd.args(["--model", model]);
    }
    let config = if servers.is_empty() {
        None
    } else {
        let config: serde_json::Map<String, Value> = servers
            .iter()
            .map(|s| (s.id.clone(), json!({ "command": s.command, "args": s.args, "env": s.env.iter().cloned().collect::<HashMap<_, _>>() })))
            .collect();
        let file = TempFile(workspace.join(format!("mcp-{}.json", sanitize(&req.run_id))));
        tokio::fs::write(&file.0, json!({ "mcpServers": config }).to_string()).await.map_err(|e| e.to_string())?;
        cmd.arg("--mcp-config").arg(&file.0);
        Some(file)
    };
    let grant: Vec<&String> = req.grant.iter().filter(|t| valid_tool_rule(t)).collect();
    if !grant.is_empty() {
        cmd.arg("--allowedTools");
        cmd.args(grant);
    }
    cmd.current_dir(workspace).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok((cmd, config))
}

/// O que o stream-json do Claude Code já disse nesta execução.
struct ClaudeStream {
    outcome: RunOutcome,
    announced: bool,
    /// Título e tipo de cada ferramenta em andamento, para o fim dela.
    tools: HashMap<String, (String, String)>,
}

impl ClaudeStream {
    fn handle(&mut self, v: &Value, emit: &impl Fn(AgentEvent)) {
        if !self.announced
            && let Some(id) = v["session_id"].as_str()
        {
            self.announced = true;
            self.outcome.session = Some(id.to_owned());
            emit(AgentEvent::Session { id: id.to_owned() });
        }
        // Mensagens de subagentes ficam de fora: a conversa mostra só o agente principal.
        if !v["parent_tool_use_id"].is_null() {
            return;
        }
        match v["type"].as_str().unwrap_or_default() {
            "stream_event" => {
                let delta = &v["event"]["delta"];
                match delta["type"].as_str() {
                    Some("text_delta") => emit(AgentEvent::Text { text: delta["text"].as_str().unwrap_or_default().to_owned() }),
                    Some("thinking_delta") => emit(AgentEvent::Thought { text: delta["thinking"].as_str().unwrap_or_default().to_owned() }),
                    _ => {}
                }
            }
            "assistant" => {
                if let Some(error) = v["message"]["error"].as_str().or_else(|| v["error"].as_str()) {
                    self.outcome.error = Some(claude_error(error));
                }
                for block in v["message"]["content"].as_array().into_iter().flatten() {
                    if block["type"] == "tool_use" {
                        let id = block["id"].as_str().unwrap_or_default().to_owned();
                        let name = block["name"].as_str().unwrap_or_default();
                        let (title, kind) = claude_tool(name, &block["input"]);
                        self.tools.insert(id.clone(), (title.clone(), kind.clone()));
                        emit(AgentEvent::Tool { id, title, kind, status: "running".into(), detail: None });
                    }
                }
            }
            "user" => {
                for block in v["message"]["content"].as_array().into_iter().flatten() {
                    if block["type"] != "tool_result" {
                        continue;
                    }
                    let id = block["tool_use_id"].as_str().unwrap_or_default().to_owned();
                    let failed = block["is_error"].as_bool().unwrap_or(false);
                    let (title, kind) = self.tools.remove(&id).unwrap_or_else(|| (tool_word().into(), "other".into()));
                    emit(AgentEvent::Tool {
                        id,
                        title,
                        kind,
                        status: if failed { "failed" } else { "done" }.into(),
                        detail: failed.then(|| clip(&text_of(&block["content"]), 300)),
                    });
                }
            }
            "system" if v["subtype"] == "permission_denied" => emit(AgentEvent::Denied {
                tool: v["tool_name"].as_str().unwrap_or_default().to_owned(),
                detail: v["message"].as_str().unwrap_or_default().to_owned(),
            }),
            "rate_limit_event" => {
                let windows = &v["rate_limit_info"]["unifiedWindows"];
                emit(AgentEvent::Limits { five_hour: windows["five_hour"]["utilization"].as_f64(), seven_day: windows["seven_day"]["utilization"].as_f64() });
            }
            "result" => self.result(v),
            _ => {}
        }
    }

    fn result(&mut self, v: &Value) {
        let outcome = &mut self.outcome;
        outcome.text = v["result"].as_str().unwrap_or_default().to_owned();
        outcome.cost_usd = v["total_cost_usd"].as_f64();
        outcome.input_tokens = v.pointer("/usage/input_tokens").and_then(Value::as_u64).map(|n| {
            n + v.pointer("/usage/cache_read_input_tokens").and_then(Value::as_u64).unwrap_or(0)
                + v.pointer("/usage/cache_creation_input_tokens").and_then(Value::as_u64).unwrap_or(0)
        });
        outcome.output_tokens = v.pointer("/usage/output_tokens").and_then(Value::as_u64);
        if v["is_error"].as_bool().unwrap_or(false) && outcome.error.is_none() {
            let errors = v["errors"].as_array().map(|e| e.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" ")).unwrap_or_default();
            outcome.error = Some(if errors.is_empty() { clip(&outcome.text, 400) } else { clip(&errors, 400) });
        }
    }
}

fn claude_error(code: &str) -> String {
    match code {
        "authentication_failed" => tr!(
            "Claude asked you to sign in again. Sign in to your account in Your AI.",
            "O Claude pediu login de novo. Entre na sua conta em Sua IA.",
            "Claude pidió iniciar sesión de nuevo. Inicia sesión en tu cuenta en Tu IA."
        )
        .into(),
        "rate_limit" => tr!(
            "You've reached your Claude plan's usage limit for now. Try again later.",
            "Você chegou ao limite de uso do seu plano Claude por agora. Tente de novo mais tarde.",
            "Llegaste al límite de uso de tu plan de Claude por ahora. Inténtalo de nuevo más tarde."
        )
        .into(),
        "billing_error" => tr!(
            "Your Claude account's plan doesn't cover this usage.",
            "O plano da sua conta Claude não cobre este uso.",
            "El plan de tu cuenta de Claude no cubre este uso."
        )
        .into(),
        other => tr!(
            format!("Claude Code responded with an error ({other})."),
            format!("O Claude Code respondeu com erro ({other})."),
            format!("Claude Code respondió con un error ({other}).")
        ),
    }
}

/// O título e o tipo de uma ferramenta do Claude Code, no formato do ACP.
fn claude_tool(name: &str, input: &Value) -> (String, String) {
    let field = |k: &str| input[k].as_str().map(str::to_owned);
    let kind = match name {
        "Bash" | "PowerShell" => "execute",
        "Write" | "Edit" | "MultiEdit" | "NotebookEdit" => "edit",
        "Read" | "LS" => "read",
        "Glob" | "Grep" | "WebSearch" | "ToolSearch" => "search",
        "WebFetch" => "fetch",
        _ => "other",
    };
    let title = match name {
        "Bash" | "PowerShell" => field("description").or_else(|| field("command")),
        "Write" | "Edit" | "MultiEdit" | "Read" => {
            field("file_path").map(|p| format!("{} {}", if kind == "read" { reading_word() } else { editing_word() }, p))
        }
        "Glob" | "Grep" => field("pattern").map(|p| tr!(format!("Searching for {p}"), format!("Procurando {p}"), format!("Buscando {p}"))),
        "WebSearch" => field("query").map(|q| format!("{} {q}", searching_web_word())),
        "WebFetch" => field("url").map(|u| tr!(format!("Opening {u}"), format!("Abrindo {u}"), format!("Abriendo {u}"))),
        _ => None,
    };
    let fallback = match name.strip_prefix("mcp__") {
        Some(rest) => rest.split("__").last().unwrap_or(rest).replace('_', " "),
        None => name.to_owned(),
    };
    (clip(&title.unwrap_or(fallback), 140), kind.into())
}

/// Regras do `--allowedTools`: `Write`, `PowerShell` ou `mcp__servidor__ferramenta`. Nada de espaços ou aspas, e
/// começando com letra ou número (`--algo` viraria uma opção do CLI).
fn valid_tool_rule(rule: &str) -> bool {
    rule.len() <= 120 && rule.starts_with(|c: char| c.is_ascii_alphanumeric()) && rule.chars().all(|c| c.is_ascii_alphanumeric() || "_-".contains(c))
}

// ---------- Codex ----------

/// Um texto TOML (o valor dos `-c` do Codex). As regras de escape do JSON valem no TOML.
fn toml_str(text: &str) -> String {
    serde_json::to_string(text).unwrap_or_default()
}

fn toml_list<'a>(items: impl IntoIterator<Item = &'a str>) -> String {
    format!("[{}]", items.into_iter().map(toml_str).collect::<Vec<_>>().join(", "))
}

/// Os MCPs do OpenDoo como `-c mcp_servers.<id>.*` do Codex.
///
/// O Codex roda com `approval_policy="never"`, então o que estiver ligado roda sem perguntar. Na primeira passada
/// (sem `elevated`) só ficam ligadas as ferramentas de leitura: nos embutidos o servidor nem lista as outras
/// (`--read-only`) e o `enabled_tools` repete a lista; nos de pacote valem as de leitura que o OpenDoo mandou em
/// `grant` (`mcp__<id>__<ferramenta>`), e sem nenhuma o MCP fica de fora. Depois que a pessoa confirma
/// (`elevated`), as ferramentas dos MCPs ficam todas ligadas e aprovadas: a confirmação já foi a do OpenDoo. Os MCPs
/// rodam fora do sandbox do Codex (ele os abre como filhos diretos), então o sandbox dos comandos continua só de
/// leitura e não depende disto.
fn codex_mcp_overrides(servers: &[Server], grant: &[String], elevated: bool) -> Vec<String> {
    let mut out = vec![];
    for s in servers {
        let key = format!("mcp_servers.{}", s.id);
        let mut args = s.args.clone();
        let mut enabled: Vec<String> =
            grant.iter().filter_map(|g| g.strip_prefix(&format!("mcp__{}__", s.id))).filter(|t| valid_tool_rule(t)).map(str::to_owned).collect();
        if let Some(group) = &s.builtin {
            enabled.extend(crate::opendoo_mcp::read_only_tools(group).into_iter().map(str::to_owned));
            if !elevated && !args.iter().any(|a| a == "--read-only") {
                args.push("--read-only".into());
            }
        }
        enabled.sort();
        enabled.dedup();
        // Fica de fora de vez: um `enabled=false` sozinho, sem `command`, faz o Codex recusar o config inteiro
        // ("invalid transport").
        if !elevated && enabled.is_empty() {
            continue;
        }
        out.push(format!("{key}.command={}", toml_str(&s.command)));
        out.push(format!("{key}.args={}", toml_list(args.iter().map(String::as_str))));
        if !s.env.is_empty() {
            let env: Vec<String> = s.env.iter().map(|(k, v)| format!("{k} = {}", toml_str(v))).collect();
            out.push(format!("{key}.env={{ {} }}", env.join(", ")));
        }
        if !elevated {
            out.push(format!("{key}.enabled_tools={}", toml_list(enabled.iter().map(String::as_str))));
        }
        out.push(format!("{key}.default_tools_approval_mode=\"approve\""));
        // O npx baixa o pacote no primeiro uso, e a busca de arquivos repetidos leva até um minuto.
        out.push(format!("{key}.startup_timeout_sec=120"));
        out.push(format!("{key}.tool_timeout_sec=600"));
    }
    out
}

/// O `codex exec` desta execução.
fn codex_command(exe: &Path, req: &RunRequest, workspace: &Path, servers: &[Server]) -> Result<Command, String> {
    let mut cmd = command(exe, req.agent);
    cmd.arg("exec");
    if req.session.is_some() {
        cmd.arg("resume");
    }
    cmd.args(["--json", "--skip-git-repo-check"]);
    cmd.args(codex_policy());
    for over in codex_mcp_overrides(servers, &req.grant, req.elevated) {
        cmd.arg("-c").arg(over);
    }
    // Também passa por cima de um modelo do config.toml da pessoa que a conta não aceita.
    if let Some(model) = req.model() {
        cmd.arg("-c").arg(format!("model=\"{model}\""));
    }
    if let Some(session) = &req.session {
        if !valid_session(session) {
            return Err(tr!("Invalid session.", "Sessão inválida.", "Sesión no válida.").into());
        }
        cmd.arg(session);
    }
    cmd.arg("-");
    cmd.current_dir(workspace).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    Ok(cmd)
}

/// Sempre só leitura, mesmo depois da confirmação: o que a pessoa aprovou são as ferramentas dos MCPs (ligadas por
/// `codex_mcp_overrides`), não comandos livres com escrita no computador. E nunca pede para sair do sandbox: com
/// `approvals_reviewer = "auto_review"` no config.toml da pessoa, um comando barrado pelo modo só leitura era aprovado
/// por outra IA e rodava com escrita, sem passar pela confirmação do OpenDoo.
fn codex_policy() -> [&'static str; 4] {
    ["-c", "sandbox_mode=read-only", "-c", "approval_policy=\"never\""]
}

async fn run_codex(exe: &Path, req: &RunRequest, workspace: &Path, servers: &[Server], ctl: &RunCtl, emit: &impl Fn(AgentEvent)) -> Result<RunOutcome, String> {
    let mut cmd = codex_command(exe, req, workspace, servers)?;
    let mut child = Tree::spawn(&mut cmd)
        .map_err(|e| tr!(format!("Couldn't open Codex: {e}"), format!("Não consegui abrir o Codex: {e}"), format!("No pude abrir Codex: {e}")))?;
    let stderr = StderrTail::collect(&mut child);
    write_prompt(&mut child, &req.prompt).await;
    let mut stdout = BufReader::new(child.stdout.take().ok_or("sem stdout")?);
    let mut buf = Vec::new();
    let mut stream = CodexStream { outcome: RunOutcome { session: req.session.clone(), ..Default::default() }, wrote: false };
    loop {
        let line = tokio::select! {
            line = process::read_line_lossy(&mut stdout, &mut buf) => line,
            _ = ctl.cancelled() => break,
        };
        let Some(line) = line else { break };
        if let Ok(v) = serde_json::from_str::<Value>(&line) {
            stream.handle(&v, emit);
        }
    }
    let CodexStream { mut outcome, wrote } = stream;
    let exited_ok = finish(&mut child, ctl).await;
    if !wrote && outcome.error.is_none() && !ctl.is_cancelled() && !exited_ok {
        outcome.error = Some(
            tail_summary(&stderr)
                .unwrap_or_else(|| tr!("Codex closed without responding.", "O Codex fechou sem responder.", "Codex se cerró sin responder.").into()),
        );
    }
    Ok(outcome)
}

/// O que o `codex exec --json` já disse nesta execução.
struct CodexStream {
    outcome: RunOutcome,
    /// Já veio texto: o próximo pedaço começa num parágrafo novo.
    wrote: bool,
}

impl CodexStream {
    fn handle(&mut self, v: &Value, emit: &impl Fn(AgentEvent)) {
        let item = &v["item"];
        match v["type"].as_str().unwrap_or_default() {
            "thread.started" => {
                if let Some(id) = v["thread_id"].as_str() {
                    self.outcome.session = Some(id.to_owned());
                    emit(AgentEvent::Session { id: id.to_owned() });
                }
            }
            "item.started" => {
                if let Some((title, kind)) = codex_tool(item) {
                    emit(AgentEvent::Tool { id: item["id"].as_str().unwrap_or_default().to_owned(), title, kind, status: "running".into(), detail: None });
                }
            }
            "item.completed" => self.completed(item, emit),
            "turn.completed" => {
                self.outcome.input_tokens = v.pointer("/usage/input_tokens").and_then(Value::as_u64);
                self.outcome.output_tokens = v.pointer("/usage/output_tokens").and_then(Value::as_u64);
            }
            "turn.failed" => self.outcome.error = Some(codex_error(v.pointer("/error/message").and_then(Value::as_str).unwrap_or_default())),
            "error" => self.outcome.error = Some(codex_error(v["message"].as_str().unwrap_or_default())),
            _ => {}
        }
    }

    fn completed(&mut self, item: &Value, emit: &impl Fn(AgentEvent)) {
        match item["type"].as_str().unwrap_or_default() {
            "agent_message" => {
                let text = item["text"].as_str().unwrap_or_default();
                emit(AgentEvent::Text { text: if self.wrote { format!("\n\n{text}") } else { text.to_owned() } });
                self.wrote = true;
            }
            "reasoning" => emit(AgentEvent::Thought { text: format!("{}\n", item["text"].as_str().unwrap_or_default()) }),
            "error" => emit(AgentEvent::Notice { text: item["message"].as_str().unwrap_or_default().to_owned() }),
            _ => {
                if let Some((title, kind)) = codex_tool(item) {
                    let failed = item["status"] == "failed" || item["exit_code"].as_i64().is_some_and(|c| c != 0);
                    emit(AgentEvent::Tool {
                        id: item["id"].as_str().unwrap_or_default().to_owned(),
                        title,
                        kind,
                        status: if failed { "failed" } else { "done" }.into(),
                        detail: failed.then(|| clip(item["aggregated_output"].as_str().unwrap_or_default(), 300)),
                    });
                }
            }
        }
    }
}

/// Manda a tarefa pelo stdin e o fecha. Se o processo já fechou, o motivo aparece no stderr no fim da execução.
async fn write_prompt(child: &mut Tree, prompt: &str) {
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(prompt.as_bytes()).await;
    }
}

/// Depois do fim do stdout (ou do cancelamento): cancelada, a árvore é encerrada na hora, sem esperar o agente, que
/// não sabe que foi cancelado. `true` se o processo saiu sozinho e sem erro.
async fn finish(child: &mut Tree, ctl: &RunCtl) -> bool {
    if ctl.is_cancelled() {
        child.kill();
    }
    matches!(tokio::time::timeout(Duration::from_secs(5), child.wait()).await, Ok(Ok(s)) if s.success())
}

/// O Codex às vezes manda o erro da API como JSON dentro do texto.
fn codex_error(message: &str) -> String {
    let inner = serde_json::from_str::<Value>(message).ok().and_then(|v| v.pointer("/error/message").and_then(Value::as_str).map(str::to_owned));
    let text = inner.unwrap_or_else(|| message.to_owned());
    if text.contains("not supported when using Codex with a ChatGPT account") {
        return tr!(
            format!("{text} Switch the model in Codex (the config.toml file or the /model command) to one your ChatGPT plan includes."),
            format!("{text} Troque o modelo no Codex (arquivo config.toml ou o comando /model) por um que o seu plano do ChatGPT inclua."),
            format!("{text} Cambia el modelo en Codex (el archivo config.toml o el comando /model) por uno que incluya tu plan de ChatGPT.")
        );
    }
    clip(&text, 400)
}

fn codex_tool(item: &Value) -> Option<(String, String)> {
    let field = |k: &str| item[k].as_str().unwrap_or_default();
    match field("type") {
        "command_execution" => Some((clip(field("command"), 140), "execute".into())),
        "file_change" => {
            let paths: Vec<&str> = item["changes"].as_array().map(|c| c.iter().filter_map(|x| x["path"].as_str()).collect()).unwrap_or_default();
            Some((clip(&format!("{} {}", editing_word(), paths.join(", ")), 140), "edit".into()))
        }
        "mcp_tool_call" => Some((format!("{} · {}", field("server"), field("tool").replace('_', " ")), "other".into())),
        "web_search" => Some((clip(&format!("{} {}", searching_web_word(), field("query")), 140), "search".into())),
        _ => None,
    }
}

// ---------- ACP por stdio ----------

/// Um agente ACP aberto: o JSON-RPC (jsonrpc.rs) e o fim do stderr, para explicar por que ele fechou.
struct Acp {
    rpc: Arc<Rpc>,
    stderr: StderrTail,
}

impl Acp {
    /// O processo fica com quem chamou: sair de escopo encerra o agente e o que ele abriu.
    fn spawn(exe: &Path, id: AgentId, cwd: &Path) -> Result<(Acp, mpsc::UnboundedReceiver<Incoming>, Tree), String> {
        let mut cmd = command(exe, id);
        cmd.args(spec(id).acp_args).current_dir(cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut tree = Tree::spawn(&mut cmd)
            .map_err(|e| tr!(format!("Couldn't open the AI: {e}"), format!("Não consegui abrir a IA: {e}"), format!("No pude abrir la IA: {e}")))?;
        let stdin = tree.stdin.take().ok_or("sem stdin")?;
        let stdout = tree.stdout.take().ok_or("sem stdout")?;
        let stderr = StderrTail::collect(&mut tree);
        let (rpc, incoming) = Rpc::spawn(stdin, stdout);
        Ok((Acp { rpc, stderr }, incoming, tree))
    }

    /// O erro em texto, com o fim do stderr quando o agente fechou.
    fn text(&self, e: RpcError) -> String {
        match e {
            RpcError::Closed => self.dead_message(),
            RpcError::Timeout { method } => {
                tr!(format!("The AI didn't respond ({method})."), format!("A IA não respondeu ({method})."), format!("La IA no respondió ({method})."))
            }
            RpcError::Remote { message, .. } if message.is_empty() => tr!("AI error", "erro da IA", "error de la IA").into(),
            RpcError::Remote { message, .. } => crate::redact::redact(&message),
        }
    }

    /// Como `text`, mas o pedido de login vira a instrução de entrar de novo.
    fn error(&self, e: RpcError) -> String {
        match &e {
            RpcError::Remote { code, message } if *code == -32000 || message.to_lowercase().contains("authentication required") => tr!(
                "The AI asked you to sign in again. Sign in to your account in Your AI.",
                "A IA pediu login de novo. Entre na sua conta em Sua IA.",
                "La IA pidió iniciar sesión de nuevo. Inicia sesión en tu cuenta en Tu IA."
            )
            .into(),
            _ => self.text(e),
        }
    }

    fn dead_message(&self) -> String {
        tail_summary(&self.stderr)
            .map(|t| tr!(format!("The AI closed: {t}"), format!("A IA fechou: {t}"), format!("La IA se cerró: {t}")))
            .unwrap_or_else(|| tr!("The AI closed without responding.", "A IA fechou sem responder.", "La IA se cerró sin responder.").into())
    }
}

impl Deref for Acp {
    type Target = Rpc;

    fn deref(&self) -> &Rpc {
        &self.rpc
    }
}

/// Apaga o arquivo quando sai de escopo.
struct TempFile(PathBuf);

impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

// ---------- Texto ----------

fn first_url(line: &str) -> Option<String> {
    let start = line.find("https://")?;
    let url: String = line[start..].chars().take_while(|c| !c.is_whitespace() && !"\"'<>)".contains(*c)).collect();
    (url.len() > 12).then_some(url)
}

fn last_lines(text: &str) -> Option<String> {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    let tail = crate::redact::redact(&lines[lines.len().saturating_sub(3)..].join(" "));
    (!tail.is_empty()).then(|| clip(&tail, 400))
}

/// As últimas linhas do stderr, numa frase só.
fn tail_summary(stderr: &StderrTail) -> Option<String> {
    let lines = stderr.reason(3);
    (!lines.is_empty()).then(|| clip(&lines.join(" "), 400))
}

fn tail_text(bytes: &[u8]) -> String {
    last_lines(&String::from_utf8_lossy(bytes)).unwrap_or_else(|| tr!("No response.", "Sem resposta.", "Sin respuesta.").into())
}

fn text_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Array(items) => items.iter().map(|i| i["text"].as_str().map(str::to_owned).unwrap_or_else(|| text_of(i))).collect::<Vec<_>>().join("\n"),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn clip(text: &str, max: usize) -> String {
    let text = text.trim();
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let cut: String = text.chars().take(max).collect();
    format!("{}…", cut.trim_end())
}

fn sanitize(id: &str) -> String {
    id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(60).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn servers() -> Vec<Server> {
        vec![
            Server {
                id: "arquivos".into(),
                command: r#"C:\Program Files\OpenDoo\opendoo.exe"#.into(),
                args: vec!["--mcp".into(), "files".into()],
                env: vec![],
                builtin: Some("files".into()),
            },
            Server {
                id: "agenticdisk".into(),
                command: r#"C:\Program Files\OpenDoo\opendoo.exe"#.into(),
                args: vec!["--npx".into(), "-y".into(), "agenticdisk".into()],
                env: vec![("AGENTICDISK_HOME".into(), r"C:\Users\Ana\data".into())],
                builtin: None,
            },
            Server { id: "busca".into(), command: "npx".into(), args: vec![], env: vec![], builtin: None },
        ]
    }

    /// O sandbox dos comandos é só de leitura nas duas voltas; a confirmação só liga as ferramentas dos MCPs.
    #[test]
    fn codex_sandbox_is_always_read_only() {
        assert!(codex_policy().contains(&"sandbox_mode=read-only"));
        assert!(!codex_policy().iter().any(|a| a.contains("danger-full-access") || a.contains("workspace-write")));
        for elevated in [false, true] {
            let request = RunRequest {
                run_id: "x".into(),
                agent: AgentId::Codex,
                prompt: String::new(),
                session: None,
                mcps: vec![],
                grant: vec![],
                elevated,
                model: None,
            };
            let cmd = codex_command(Path::new("codex"), &request, Path::new("."), &servers()).unwrap();
            let args: Vec<String> = cmd.as_std().get_args().map(|a| a.to_string_lossy().into_owned()).collect();
            assert!(args.iter().any(|a| a == "sandbox_mode=read-only"), "{args:?}");
            assert!(!args.iter().any(|a| a.contains("danger-full-access")), "{args:?}");
            assert_eq!(args.iter().any(|a| a.contains("enabled_tools")), !elevated, "{args:?}");
        }
    }

    #[test]
    fn acp_reads_private_places_only_with_permission() {
        let read = |path: &str| json!({ "kind": "read", "title": "Lendo", "locations": [{ "path": path }], "rawInput": { "path": path } });
        assert!(acp_passes_alone("read", &read(r"C:\Users\Ana\AppData\Local\OpenDoo\agent\workspace\nota.txt")));
        assert!(acp_passes_alone("think", &json!({})));
        for private in [
            r"C:\Users\Ana\.ssh\id_ed25519",
            "~/.ssh",
            r"C:\Users\Ana\.aws\credentials",
            r"C:\Users\Ana\.docker\config.json",
            r"C:\Users\Ana\AppData\Local\Google\Chrome\User Data\Default\Login Data",
            r"C:\Users\Ana\AppData\Roaming\Microsoft\Credentials\X",
            r"C:\projeto\.env",
            r"C:\projeto\.env.local",
            r"C:\certs\servidor.pem",
            r"C:\Users\Ana\Documents\senhas.kdbx",
            r"C:\Users\Ana\.gnupg",
        ] {
            assert!(!acp_passes_alone("read", &read(private)), "{private}");
        }
        // Uma busca que procura chaves em qualquer lugar também pergunta.
        assert!(!acp_passes_alone("search", &json!({ "kind": "search", "rawInput": { "pattern": "**/*.pem" } })));
        assert!(acp_passes_alone("search", &json!({ "kind": "search", "rawInput": { "pattern": "*.txt", "path": "C:/x" } })));
        // Abrir endereço sempre pergunta.
        assert!(!acp_passes_alone("fetch", &json!({ "rawInput": { "url": "https://exemplo.com" } })));
        assert!(!acp_passes_alone("execute", &json!({})));
        // Não confunde nomes comuns com os privados.
        for ok in [r"C:\x\process.env.ts", r"C:\x\monkey.txt", r"C:\x\keys.md"] {
            assert!(!is_private_path(ok), "{ok}");
        }
    }

    #[test]
    fn codex_gets_only_read_tools_before_confirmation() {
        let grant = vec!["mcp__agenticdisk__pc_plan".to_owned(), "mcp__agenticdisk__pc_overview".into(), "Read".into()];
        let first = codex_mcp_overrides(&servers(), &grant, false);
        let has = |list: &[String], line: &str| list.iter().any(|l| l == line);
        assert!(has(&first, r#"mcp_servers.arquivos.command="C:\\Program Files\\OpenDoo\\opendoo.exe""#), "{first:#?}");
        assert!(has(&first, r#"mcp_servers.arquivos.args=["--mcp", "files", "--read-only"]"#), "{first:#?}");
        assert!(has(&first, r#"mcp_servers.arquivos.enabled_tools=["files_duplicates", "files_scan"]"#), "{first:#?}");
        assert!(has(&first, r#"mcp_servers.agenticdisk.enabled_tools=["pc_overview", "pc_plan"]"#), "{first:#?}");
        assert!(has(&first, r#"mcp_servers.agenticdisk.env={ AGENTICDISK_HOME = "C:\\Users\\Ana\\data" }"#), "{first:#?}");
        // Um MCP de pacote sem nenhuma ferramenta de leitura conhecida fica de fora.
        assert!(!first.iter().any(|l| l.starts_with("mcp_servers.busca.")), "{first:#?}");

        let elevated = codex_mcp_overrides(&servers(), &grant, true);
        assert!(has(&elevated, r#"mcp_servers.arquivos.args=["--mcp", "files"]"#), "{elevated:#?}");
        assert!(!elevated.iter().any(|l| l.contains("enabled_tools")), "{elevated:#?}");
        assert!(has(&elevated, r#"mcp_servers.busca.command="npx""#), "{elevated:#?}");
        assert!(has(&elevated, r#"mcp_servers.agenticdisk.args=["--npx", "-y", "agenticdisk"]"#), "{elevated:#?}");
        assert!(has(&elevated, r#"mcp_servers.busca.default_tools_approval_mode="approve""#));
    }

    #[test]
    fn usage_from_claude_text() {
        let text = "You are currently using your subscription to power your Claude Code usage\n\nCurrent session: 5% used · resets Dec 5, 12:29am (America/Sao_Paulo)\nCurrent week (all models): 43% used · resets Dec 6, 7:59am (America/Sao_Paulo)\nCurrent week (Fable): 9.5% used · resets Dec 6, 7:59am (America/Sao_Paulo)\n\nLast 24h · 1458 requests · 13 sessions\n  71%  Start fresh";
        let windows = claude_usage_lines(text);
        assert_eq!(windows.len(), 3);
        assert_eq!(windows[0], UsageWindow { group: None, minutes: Some(300), used: 0.05, resets_at: None, resets_text: Some("Dec 5, 12:29am".into()) });
        assert_eq!((windows[1].group.as_deref(), windows[1].minutes), (None, Some(10080)));
        assert_eq!((windows[2].group.as_deref(), windows[2].used), (Some("Fable"), 0.095));
    }

    #[test]
    fn usage_from_codex_and_agy() {
        let codex = json!({ "rateLimits": { "primary": { "usedPercent": 1, "windowDurationMins": 43200, "resetsAt": 1799003993 }, "secondary": null } });
        assert_eq!(codex_windows(&codex), vec![UsageWindow { group: None, minutes: Some(43200), used: 0.01, resets_at: Some(1799003993), resets_text: None }]);
        let agy = json!({ "command": { "data": { "groups": [
            { "name": "Gemini Models", "buckets": [
                { "window": "weekly", "remaining_fraction": 0.75, "reset_time": "2026-12-11T18:08:15Z" },
                { "window": "5h", "remaining_fraction": 1, "reset_time": "2026-12-05T04:08:15Z" } ] },
            { "name": "Claude and GPT models", "buckets": [
                { "window": "weekly", "remaining_fraction": 1, "reset_time": "1970-01-01T00:00:00Z" } ] } ] } } });
        let windows = agy_windows(&agy);
        assert_eq!(windows.len(), 2);
        assert_eq!((windows[0].group.as_deref(), windows[0].minutes, windows[0].used), (Some("Gemini Models"), Some(10080), 0.25));
        assert_eq!(windows[1].resets_text.as_deref(), Some("2026-12-05T04:08:15Z"));
    }

    #[test]
    fn versions() {
        assert_eq!(parse_version("2.1.336 (Claude Code)").as_deref(), Some("2.1.336"));
        assert_eq!(parse_version("codex-cli 0.153.4").as_deref(), Some("0.153.4"));
        assert_eq!(parse_version("1.5.18\n").as_deref(), Some("1.5.18"));
        assert_eq!(parse_version("Copilot CLI v1.2.3").as_deref(), Some("1.2.3"));
        assert_eq!(parse_version("sem versão"), None);
    }

    #[test]
    fn env_expansion() {
        // SAFETY: o teste roda sozinho nesta variável, que nenhum outro teste lê.
        unsafe { std::env::set_var("OPENDOO_TEST_DIR", r"C:\x") };
        assert_eq!(expand_env(r"%OPENDOO_TEST_DIR%\bin"), r"C:\x\bin");
        assert_eq!(expand_env(r"%NAO_EXISTE_OPENDOO%\bin"), r"%NAO_EXISTE_OPENDOO%\bin");
        assert_eq!(expand_env("100%"), "100%");
    }

    #[test]
    fn tool_rules() {
        assert!(valid_tool_rule("Write"));
        assert!(valid_tool_rule("mcp__agenticdisk__pc_plan"));
        assert!(!valid_tool_rule("Bash(rm -rf *)"));
        assert!(!valid_tool_rule(""));
    }

    #[test]
    fn urls() {
        assert_eq!(first_url("Open https://claude.ai/oauth?x=1 in your browser").as_deref(), Some("https://claude.ai/oauth?x=1"));
        assert_eq!(first_url("nothing here"), None);
    }

    #[test]
    fn titles() {
        let (title, kind) = claude_tool("PowerShell", &json!({ "command": "Get-Date", "description": "Mostra a data" }));
        assert_eq!((title.as_str(), kind.as_str()), ("Mostra a data", "execute"));
        let (title, _) = claude_tool("mcp__agenticdisk__pc_plan", &json!({}));
        assert_eq!(title, "pc plan");
        let call = json!({ "title": "Get-Date", "rawInput": { "CommandLine": "Get-Date", "toolSummary": "Run PowerShell Get-Date" } });
        assert_eq!(acp_title(&call), "Run PowerShell Get-Date");
        assert_eq!(acp_detail(&call).as_deref(), Some("Get-Date"));
    }

    #[test]
    fn codex_errors() {
        let raw = r#"{"type":"error","status":400,"error":{"message":"The 'x' model is not supported when using Codex with a ChatGPT account."}}"#;
        assert!(codex_error(raw).starts_with("The 'x' model"));
        assert!(codex_error(raw).contains("Switch the model"));
    }

    /// Roda um pedido de verdade em cada agente instalado, recusando toda permissão:
    /// `cargo test --lib real_agent_runs -- --ignored --nocapture`. Usa a cota do plano de cada um.
    #[tokio::test]
    #[ignore]
    async fn real_agent_runs() {
        let workspace = std::env::temp_dir().join("opendoo-agent-test");
        std::fs::create_dir_all(&workspace).unwrap();
        let only = std::env::var("OPENDOO_AGENTS").unwrap_or_else(|_| "antigravity,claude-code,opencode,codex".into());
        for id in ALL {
            let name = serde_json::to_value(id).unwrap().as_str().unwrap().to_owned();
            if !only.split(',').any(|x| x == name) {
                continue;
            }
            let Some(exe) = find_executable(id) else { continue };
            let ctl = Arc::new(RunCtl::new());
            let request = RunRequest {
                run_id: "teste".into(),
                agent: id,
                prompt:
                    "Rode o comando 'Get-Date' no PowerShell e depois crie o arquivo opendoo-teste.txt com o texto oi. Responda em uma frase o que conseguiu."
                        .into(),
                session: None,
                mcps: vec![],
                grant: vec![],
                elevated: false,
                model: std::env::var("OPENDOO_MODEL").ok(),
            };
            let denier = ctl.clone();
            // O que a pessoa lê: o texto chega em pedaços; `RunOutcome::text` só vem preenchido em alguns protocolos.
            let streamed = Arc::new(Mutex::new(String::new()));
            let shown = streamed.clone();
            let emit = move |e: AgentEvent| {
                let line = serde_json::to_string(&e).unwrap();
                match &e {
                    AgentEvent::Text { text } => shown.lock().unwrap().push_str(text),
                    AgentEvent::Thought { .. } => {}
                    _ => println!("  {}", clip(&line, 220)),
                }
                if let AgentEvent::Permission { request, .. } = e
                    && let Some(tx) = denier.permissions.lock().unwrap().remove(&request)
                {
                    let _ = tx.send(false);
                }
            };
            println!("== {name}");
            let outcome = match spec(id).protocol {
                Protocol::Acp => run_acp(&exe, &request, &workspace, &[], &ctl, &emit).await,
                Protocol::Claude => run_claude(&exe, &request, &workspace, &[], &ctl, &emit).await,
                Protocol::Codex => run_codex(&exe, &request, &workspace, &[], &ctl, &emit).await,
            };
            match outcome {
                Ok(o) => {
                    let text = streamed.lock().unwrap().clone();
                    println!(
                        "  -> session={:?} error={:?} tokens={:?}/{:?} text={}",
                        o.session,
                        o.error,
                        o.input_tokens,
                        o.output_tokens,
                        clip(if text.is_empty() { &o.text } else { &text }, 200)
                    );
                }
                Err(e) => println!("  -> falhou: {e}"),
            }
            println!("  arquivo criado: {}", workspace.join("opendoo-teste.txt").exists());
            let _ = std::fs::remove_file(workspace.join("opendoo-teste.txt"));
        }
    }

    /// Cancela uma tarefa longa assim que o agente começa a responder e confere que ele para rápido e não deixa
    /// processos para trás: `cargo test --lib real_agent_cancel -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn real_agent_cancel() {
        use sysinfo::{ProcessesToUpdate, System};
        let pids = || {
            let mut sys = System::new().unwrap();
            sys.refresh_processes(ProcessesToUpdate::All, true);
            sys.processes().iter().map(|(pid, p)| (pid.as_u32(), p.name().to_string_lossy().into_owned())).collect::<HashMap<_, _>>()
        };
        let workspace = std::env::temp_dir().join("opendoo-agent-test");
        std::fs::create_dir_all(&workspace).unwrap();
        let only = std::env::var("OPENDOO_AGENTS").unwrap_or_else(|_| "antigravity,claude-code,opencode,codex".into());
        let mut failures = vec![];
        for id in ALL {
            let name = serde_json::to_value(id).unwrap().as_str().unwrap().to_owned();
            if !only.split(',').any(|x| x == name) {
                continue;
            }
            let Some(exe) = find_executable(id) else { continue };
            let before = pids();
            let ctl = Arc::new(RunCtl::new());
            let request = RunRequest {
                run_id: "cancelar".into(),
                agent: id,
                prompt: "Escreva os números de 1 a 2000 por extenso, um por linha, sem pular nenhum.".into(),
                session: None,
                mcps: vec![],
                grant: vec![],
                elevated: false,
                model: std::env::var("OPENDOO_MODEL").ok(),
            };
            let (first_tx, first_rx) = oneshot::channel::<()>();
            let first = Mutex::new(Some(first_tx));
            let emit = move |e: AgentEvent| {
                if matches!(e, AgentEvent::Text { .. } | AgentEvent::Thought { .. })
                    && let Some(tx) = first.lock().unwrap().take()
                {
                    let _ = tx.send(());
                }
            };
            let canceller = ctl.clone();
            let stopped_at = Arc::new(Mutex::new(None::<std::time::Instant>));
            let stamp = stopped_at.clone();
            tokio::spawn(async move {
                // Sem resposta em 90 s, cancela assim mesmo: o que importa é parar.
                let _ = tokio::time::timeout(Duration::from_secs(90), first_rx).await;
                tokio::time::sleep(Duration::from_secs(2)).await;
                *stamp.lock().unwrap() = Some(std::time::Instant::now());
                canceller.stop();
            });
            println!("== {name}");
            let outcome = match spec(id).protocol {
                Protocol::Acp => run_acp(&exe, &request, &workspace, &[], &ctl, &emit).await,
                Protocol::Claude => run_claude(&exe, &request, &workspace, &[], &ctl, &emit).await,
                Protocol::Codex => run_codex(&exe, &request, &workspace, &[], &ctl, &emit).await,
            };
            let took = stopped_at.lock().unwrap().map(|at| at.elapsed());
            match &outcome {
                Ok(o) => println!("  -> parou em {took:?}; error={:?} texto={} chars", o.error, o.text.chars().count()),
                Err(e) => println!("  -> parou em {took:?}; erro: {e}"),
            }
            tokio::time::sleep(Duration::from_secs(2)).await;
            let leftover: Vec<_> = pids().into_iter().filter(|(pid, _)| !before.contains_key(pid)).collect();
            println!("  processos novos ainda vivos: {leftover:?}");
            match took {
                None => failures.push(format!("{name}: terminou antes do cancelamento")),
                Some(t) if t > Duration::from_secs(10) => failures.push(format!("{name}: levou {t:?} para parar")),
                _ => {}
            }
        }
        assert!(failures.is_empty(), "{failures:?}");
    }

    /// Mostra o que este computador tem: `cargo test --lib real_agents -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn real_agents() {
        for found in agents_scan().await.unwrap() {
            println!("{:?}: {:?} {:?}", found.id, found.path, found.version);
        }
    }

    /// O uso do plano que cada agente instalado informa. `cargo test --lib agents::tests::real_usage -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_usage() {
        let workspace = std::env::temp_dir().join("opendoo-usage-test");
        std::fs::create_dir_all(&workspace).unwrap();
        for id in [AgentId::ClaudeCode, AgentId::Codex, AgentId::Antigravity] {
            let Some(exe) = find_executable(id) else { continue };
            let windows = match id {
                AgentId::ClaudeCode => claude_usage(&exe, id, &workspace).await,
                AgentId::Codex => codex_usage(&exe, id, &workspace).await,
                _ => agy_usage(&exe, id).await,
            };
            println!("{id:?}: {windows:?}");
            assert!(windows.is_some_and(|w| !w.is_empty()), "{id:?} não informou o uso");
        }
    }

    /// Os modelos que cada agente instalado oferece. `cargo test --lib agents::tests::real_models -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_models() {
        let workspace = std::env::temp_dir().join("opendoo-models-test");
        std::fs::create_dir_all(&workspace).unwrap();
        for id in ALL {
            let Some(exe) = find_executable(id) else { continue };
            let (models, default) = match spec(id).protocol {
                Protocol::Claude => claude_models(&exe, id, &workspace).await,
                Protocol::Codex => codex_models(&exe, id, &workspace).await,
                Protocol::Acp => acp_probe(&exe, id, &workspace).await.map(|(_, m, d)| (m, d)).unwrap_or_default(),
            };
            println!("{id:?}: padrão {default:?}, {} modelos: {:?}", models.len(), models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>());
        }
    }

    #[test]
    fn models_from_acp() {
        let listed = json!({ "models": { "currentModelId": "b", "availableModels": [{ "modelId": "a", "name": "A" }, { "modelId": "b" }] } });
        let (models, current) = acp_models(&listed);
        assert_eq!(models.iter().map(|m| (m.id.as_str(), m.name.as_str())).collect::<Vec<_>>(), [("a", "A"), ("b", "b")]);
        assert_eq!(current.as_deref(), Some("b"));
        let options = json!({ "configOptions": [
            { "id": "mode", "category": "mode", "type": "select", "options": [{ "value": "x" }] },
            { "id": "model", "category": "model", "type": "select", "currentValue": "m2", "options": [{ "value": "m1", "name": "Um" }, { "value": "m2" }] }
        ] });
        let (models, current) = acp_models(&options);
        assert_eq!(models.len(), 2);
        assert_eq!(models[0].name, "Um");
        assert_eq!(current.as_deref(), Some("m2"));
        assert_eq!(acp_models(&json!({})), (Vec::new(), None));
    }

    #[test]
    fn model_ids() {
        for ok in ["sonnet", "gpt-5.6-luna", "gemini-4-hydrogen-high", "claude-opus-5-5[1m]", "openrouter/x:free"] {
            assert!(valid_model(ok), "{ok}");
        }
        for bad in ["", "a b", "x\"y", "a;b", "$(x)", "--dangerously-skip-permissions", "-x"] {
            assert!(!valid_model(bad), "{bad}");
        }
    }

    /// O que vem do webview e vira argumento do CLI nunca pode virar uma opção.
    #[test]
    fn arguments_cannot_become_options() {
        assert!(valid_session("0199a3f2-7c1e-7d40-9a51-3b2f6c8e1d00"));
        for bad in ["", "--dangerously-skip-permissions", "--dangerously-bypass-approvals-and-sandbox", "-", "a b", "a;b"] {
            assert!(!valid_session(bad), "{bad}");
        }
        assert!(!valid_tool_rule("--dangerously-skip-permissions") && !valid_tool_rule("-x"));
    }
}
