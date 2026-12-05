//! Cliente MCP (Model Context Protocol) por stdio.
//!
//! O agente local "instala" um MCP pedindo ao Rust para rodá-lo com `npx -y <pacote>`. O OpenDoo usa um cache npm
//! e uma pasta de dados só dele, então um MCP instalado pelo OpenDoo não reaproveita nada que outro programa já
//! tenha baixado neste computador. O webview não escolhe o comando: só nome de pacote e argumentos validados.
//! Os MCPs embutidos (`builtin`) rodam o próprio executável do OpenDoo com `--mcp <grupo>` (opendoo_mcp.rs).

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State};
use tokio::process::Command;

use crate::{
    jsonrpc::{Incoming, Rpc, RpcError},
    process::{self, StderrTail, Tree},
};

const PROTOCOL: &str = "2025-06-18";

type Reply = Result<Value, String>;

struct Server {
    rpc: Arc<Rpc>,
    stderr: StderrTail,
    tree: Mutex<Tree>,
}

/// Um MCP que terminou o handshake. Só entra no mapa pronto para uso; se o processo morrer depois, `server.alive()`
/// vira falso e o próximo `mcp_start` o substitui.
struct Running {
    server: Arc<Server>,
    info: StartInfo,
}

#[derive(Default)]
pub struct McpHub {
    servers: tokio::sync::Mutex<HashMap<String, Running>>,
    /// Uma partida de cada vez por MCP. Fica fora de `servers` para que baixar e iniciar um MCP (que pode levar
    /// minutos na primeira vez) não trave as chamadas aos outros.
    starting: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
}

/// Um MCP do catálogo: um pacote npm (`package` e `node`) ou um dos MCPs embutidos no próprio OpenDoo (`builtin`,
/// o grupo de opendoo_mcp.rs). Exatamente um dos dois.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpSpec {
    pub id: String,
    #[serde(default)]
    pub package: Option<String>,
    #[serde(default)]
    pub builtin: Option<String>,
    /// Versão principal mínima do Node.js, a que o pacote declara em `engines`.
    #[serde(default)]
    pub node: Option<u32>,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
}

/// Como rodar um MCP já conferido.
#[derive(Debug, PartialEq)]
pub enum Launch<'a> {
    Package { package: &'a str, node: u32 },
    Builtin { group: &'a str },
}

/// Os argumentos que um MCP embutido aceita.
const BUILTIN_ARGS: &[&str] = &["--read-only"];

impl McpSpec {
    /// Confere o que veio do webview antes de rodar qualquer coisa.
    pub fn launch(&self) -> Result<Launch<'_>, String> {
        if !valid_id(&self.id) {
            return Err(tr!("Invalid tool.", "Ferramenta inválida.", "Herramienta no válida.").into());
        }
        let launch = match (self.package.as_deref(), self.builtin.as_deref()) {
            (Some(package), None) if valid_package(package) => {
                let id = &self.id;
                let node = self.node.ok_or_else(|| {
                    tr!(
                        format!("The tool {id} doesn't say which Node.js it needs."),
                        format!("A ferramenta {id} não diz qual Node.js precisa."),
                        format!("La herramienta {id} no dice qué Node.js necesita.")
                    )
                })?;
                Launch::Package { package, node }
            }
            (None, Some(group)) if crate::opendoo_mcp::GROUPS.contains(&group) => {
                if let Some(bad) = self.args.iter().find(|a| !BUILTIN_ARGS.contains(&a.as_str())) {
                    return Err(arg_not_allowed(bad));
                }
                Launch::Builtin { group }
            }
            _ => {
                let id = &self.id;
                return Err(tr!(format!("Invalid tool: {id}"), format!("Ferramenta inválida: {id}"), format!("Herramienta no válida: {id}")));
            }
        };
        if let Some(bad) = self.args.iter().find(|a| !valid_arg(a)) {
            return Err(arg_not_allowed(bad));
        }
        if let Some((k, _)) = self.env.iter().find(|(k, v)| !valid_env_key(k) || !valid_arg(v)) {
            return Err(tr!(
                format!("Environment variable not allowed: {k}. OpenDoo only passes on the known settings from the catalog."),
                format!("Variável de ambiente não permitida: {k}. O OpenDoo só repassa as configurações conhecidas do catálogo."),
                format!("Variable de entorno no permitida: {k}. OpenDoo solo pasa las configuraciones conocidas del catálogo.")
            ));
        }
        Ok(launch)
    }
}

fn arg_not_allowed(arg: &str) -> String {
    tr!(format!("Argument not allowed: {arg}"), format!("Argumento não permitido: {arg}"), format!("Argumento no permitido: {arg}"))
}

fn no_exe(e: std::io::Error) -> String {
    tr!(
        format!("Couldn't find the OpenDoo program file: {e}"),
        format!("Não achei o executável do OpenDoo: {e}"),
        format!("No encontré el ejecutable de OpenDoo: {e}")
    )
}

/// As variáveis de ambiente que o catálogo (src/data/catalog.ts) passa aos MCPs. Só estas: uma variável qualquer pode
/// mudar o programa que roda (`NODE_OPTIONS=--require=\\servidor\x.js` faz o Node carregar código de fora, e `PATH`,
/// `COMSPEC` e `npm_config_*` trocam o que o npx abre). Um MCP novo no catálogo com variáveis entra aqui também.
const ALLOWED_ENV: &[&str] =
    &["AGENTICDISK_HOME", "DDG_MAX_RESULTS", "DDG_MAX_SNIPPET_LENGTH", "DDG_OUTPUT_FORMAT", "RATE_LIMIT_PER_SECOND", "LOG_LEVEL", "DEFAULT_LIMIT"];

/// `opendoo --npx -y <pacote> [args]`: o agente roda um MCP de pacote por aqui, e não por `cmd /c npx ...`. O cmd
/// interpretaria `&`, `%` e `^` dos caminhos (uma pasta "OneDrive - Empresa & Cia" quebraria ou viraria outro comando);
/// o Rust abre o `npx.cmd` escapando cada argumento. O stdio é o do agente, e o node morre junto com este processo.
pub fn run_npx(args: &[String]) -> i32 {
    let valid = matches!(args, [y, package, ..] if y == "-y" && valid_package(package));
    if !valid {
        eprintln!("Pedido inválido para o npx.");
        return 2;
    }
    let mut cmd = std::process::Command::new(if cfg!(windows) { "npx.cmd" } else { "npx" });
    cmd.args(args);
    process::run_attached(cmd).unwrap_or_else(|e| {
        eprintln!("Não consegui rodar o npx (o Node.js está instalado?): {e}");
        1
    })
}

/// Como o agente roda um MCP de pacote: no Windows pelo próprio OpenDoo (`run_npx`), fora dele pelo `npx` direto.
pub fn npx_command(package: &str, args: impl IntoIterator<Item = String>) -> Result<(String, Vec<String>), String> {
    let mut all = Vec::new();
    let program = if cfg!(windows) {
        all.push("--npx".to_owned());
        std::env::current_exe().map_err(no_exe)?.display().to_string()
    } else {
        "npx".to_owned()
    };
    all.extend(["-y".to_owned(), package.to_owned()]);
    all.extend(args);
    Ok((program, all))
}

/// O próprio executável do OpenDoo com `--mcp <grupo>`: o MCP embutido não depende de Node nem de download.
pub fn builtin_command(group: &str, args: &[String]) -> Result<(PathBuf, Vec<String>), String> {
    let exe = std::env::current_exe().map_err(no_exe)?;
    let mut all = vec!["--mcp".to_owned(), group.to_owned()];
    all.extend(args.iter().cloned());
    // As ferramentas respondem no idioma do app, também quando quem as abre é um agente.
    all.extend(["--lang".to_owned(), crate::i18n::code().to_owned()]);
    Ok((exe, all))
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StartInfo {
    pub tools: Vec<Value>,
    pub instructions: Option<String>,
    pub server_name: Option<String>,
    pub server_version: Option<String>,
    pub ms: u64,
    /// Primeira vez que o OpenDoo roda este MCP: o npx baixou o pacote agora.
    pub first_run: bool,
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Nome de pacote npm, com escopo e versão opcionais.
pub fn valid_package(p: &str) -> bool {
    let (body, version) = match p.rfind('@') {
        Some(i) if i > 0 => (&p[..i], Some(&p[i + 1..])),
        _ => (p, None),
    };
    let part = |s: &str| {
        !s.is_empty()
            && s.len() <= 214
            && s.chars().next().is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
            && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "._-".contains(c))
    };
    let body_ok = match body.strip_prefix('@') {
        Some(scoped) => scoped.split_once('/').is_some_and(|(scope, name)| part(scope) && part(name)),
        None => part(body),
    };
    body_ok && version.is_none_or(|v| !v.is_empty() && v.chars().all(|c| c.is_ascii_alphanumeric() || ".-_".contains(c)))
}

/// Argumentos e valores de ambiente: sem espaços nem caracteres de shell. Caminhos entram por marcadores.
pub fn valid_arg(a: &str) -> bool {
    !a.is_empty() && a.len() <= 200 && a.chars().all(|c| c.is_ascii_alphanumeric() || "._:/=@{}-".contains(c))
}

pub fn valid_env_key(k: &str) -> bool {
    ALLOWED_ENV.contains(&k)
}

/// As pastas que os marcadores dos argumentos viram.
pub struct Folders {
    pub data: PathBuf,
    pub home: PathBuf,
    pub downloads: PathBuf,
    pub documents: PathBuf,
    pub desktop: PathBuf,
}

impl Folders {
    /// As pastas do usuário vêm do Windows, não de `home\Documents`: com o backup do OneDrive ligado, Documentos e
    /// Área de Trabalho ficam dentro da pasta do OneDrive.
    pub fn of(app: &AppHandle, data: PathBuf) -> Self {
        let paths = app.path();
        let home = paths.home_dir().ok().or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from)).unwrap_or_default();
        Self {
            downloads: paths.download_dir().unwrap_or_else(|_| home.join("Downloads")),
            documents: paths.document_dir().unwrap_or_else(|_| home.join("Documents")),
            desktop: paths.desktop_dir().unwrap_or_else(|_| home.join("Desktop")),
            data,
            home,
        }
    }
}

/// Troca `{data}`, `{home}`, `{downloads}`, `{documents}` e `{desktop}` por caminhos reais.
pub fn expand(value: &str, folders: &Folders) -> String {
    let path = |p: &Path| p.display().to_string();
    value
        .replace("{data}", &path(&folders.data))
        .replace("{downloads}", &path(&folders.downloads))
        .replace("{documents}", &path(&folders.documents))
        .replace("{desktop}", &path(&folders.desktop))
        .replace("{home}", &path(&folders.home))
}

/// A versão principal em "v22.23.4", que é como o `node --version` responde.
pub fn node_major(version: &str) -> Option<u32> {
    version.trim().strip_prefix('v')?.split('.').next()?.parse().ok()
}

/// O que dizer a quem não tem o Node.js que o MCP pede. `None` quando o Node instalado serve.
///
/// O npx só avisa e roda assim mesmo. O OpenDoo para antes: um MCP que move arquivos não deve rodar num Node que o
/// autor do pacote não cobre, e "atualize o Node.js" é um erro que a pessoa consegue resolver.
pub fn node_problem(installed: Option<&str>, required: u32) -> Option<String> {
    let need = tr!(
        format!("For this action OpenDoo uses Node.js, a free program, version {required} or newer"),
        format!("Para esta ação o OpenDoo usa o Node.js, um programa gratuito, na versão {required} ou mais nova"),
        format!("Para esta acción OpenDoo usa Node.js, un programa gratuito, en la versión {required} o más reciente")
    );
    // O OpenDoo lê o PATH ao abrir: o Node.js recém-instalado só aparece depois de fechar e abrir o app.
    let how = tr!(
        format!(
            "Download the LTS installer from https://nodejs.org (the recommended one, if it's {required} or newer), install it, close OpenDoo and open it again."
        ),
        format!(
            "Baixe em https://nodejs.org o instalador da versão LTS (a recomendada, se for a {required} ou mais nova), instale, feche o OpenDoo e abra de novo."
        ),
        format!(
            "Descarga desde https://nodejs.org el instalador de la versión LTS (la recomendada, si es la {required} o más reciente), instálalo, cierra OpenDoo y ábrelo de nuevo."
        )
    );
    let Some(version) = installed else {
        return Some(tr!(
            format!("{need}, and it isn't installed on this computer. {how}"),
            format!("{need}, e ele não está instalado neste computador. {how}"),
            format!("{need}, y no está instalado en esta computadora. {how}")
        ));
    };
    let have = version.trim().trim_start_matches('v');
    (node_major(version)? < required).then(|| {
        tr!(
            format!("{need}, and this computer has Node.js {have}, which is too old. {how}"),
            format!("{need}, e este computador tem o Node.js {have}, que é antigo demais. {how}"),
            format!("{need}, y esta computadora tiene Node.js {have}, que es demasiado antiguo. {how}")
        )
    })
}

/// O que `node --version` responde neste computador, ou `None` se não há Node.js no PATH.
pub async fn installed_node() -> Option<String> {
    let mut cmd = Command::new("node");
    cmd.arg("--version");
    let out = process::output(&mut cmd, Duration::from_secs(15)).await?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_owned())
}

impl Server {
    async fn request(&self, method: &str, params: Value, timeout: Duration) -> Reply {
        self.rpc.request(method, params, timeout).await.map_err(|e| match e {
            RpcError::Closed => self.dead_message(),
            RpcError::Timeout { .. } => {
                let secs = timeout.as_secs();
                tr!(
                    format!("The tool didn't respond within {secs} s ({method})."),
                    format!("A ferramenta não respondeu em {secs} s ({method})."),
                    format!("La herramienta no respondió en {secs} s ({method}).")
                )
            }
            RpcError::Remote { message, .. } if message.is_empty() => {
                tr!("The tool responded with an error.", "A ferramenta respondeu com um erro.", "La herramienta respondió con un error.").into()
            }
            // O erro vem do pacote de terceiros e pode repetir a chave ou o token que ele recebeu.
            RpcError::Remote { message, .. } => crate::redact::redact(&message),
        })
    }

    fn dead_message(&self) -> String {
        let tail = self.stderr.reason(6);
        if tail.is_empty() {
            tr!("The tool closed without explaining why.", "A ferramenta fechou sem explicar o motivo.", "La herramienta se cerró sin explicar el motivo.")
                .into()
        } else {
            let tail = tail.join(" | ");
            tr!(format!("The tool closed: {tail}"), format!("A ferramenta fechou: {tail}"), format!("La herramienta se cerró: {tail}"))
        }
    }

    fn alive(&self) -> bool {
        self.rpc.is_alive()
    }

    /// Encerra o processo e o que ele abriu (o npx abre o node como filho).
    fn kill(&self) {
        if let Ok(mut tree) = self.tree.lock() {
            tree.kill();
        }
    }
}

impl McpHub {
    /// Fecha todos os MCPs. Usado quando o app sai.
    pub fn stop_all_blocking(&self) {
        if let Ok(servers) = self.servers.try_lock() {
            for running in servers.values() {
                running.server.kill();
            }
        }
    }
}

pub async fn dirs(app: &AppHandle, id: &str) -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("mcp");
    let cache = base.join("npm-cache");
    let data = base.join("data").join(id);
    let marker = base.join("installed").join(id);
    for d in [&cache, &data, &base.join("installed")] {
        tokio::fs::create_dir_all(d).await.map_err(|e| {
            let d = d.display();
            tr!(format!("Couldn't create {d}: {e}"), format!("Não consegui criar {d}: {e}"), format!("No pude crear {d}: {e}"))
        })?;
    }
    Ok((cache, data, marker))
}

async fn spawn(app: &AppHandle, spec: &McpSpec) -> Result<Arc<Server>, String> {
    let package = match spec.launch()? {
        Launch::Package { package, .. } => package,
        Launch::Builtin { group } => {
            let (exe, args) = builtin_command(group, &spec.args)?;
            let mut cmd = Command::new(exe);
            cmd.args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
            for (k, v) in &spec.env {
                cmd.env(k, v);
            }
            let tree = Tree::spawn(&mut cmd).map_err(|e| {
                tr!(
                    format!("Couldn't open one of OpenDoo's own tools: {e}"),
                    format!("Não consegui abrir uma ferramenta do próprio OpenDoo: {e}"),
                    format!("No pude abrir una herramienta del propio OpenDoo: {e}")
                )
            })?;
            return Server::attach(tree);
        }
    };
    let (cache, data, _) = dirs(app, &spec.id).await?;
    let folders = Folders::of(app, data);

    let program = if cfg!(windows) { "npx.cmd" } else { "npx" };
    let mut cmd = Command::new(program);
    cmd.arg("-y").arg(package);
    for a in &spec.args {
        cmd.arg(expand(a, &folders));
    }
    cmd.current_dir(&folders.data)
        .env("npm_config_cache", &cache)
        .env("npm_config_update_notifier", "false")
        .env("npm_config_fund", "false")
        .env("npm_config_audit", "false")
        .env("npm_config_yes", "true")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in &spec.env {
        cmd.env(k, expand(v, &folders));
    }

    let tree = Tree::spawn(&mut cmd).map_err(|e| {
        tr!(
            format!("Couldn't run npx (is Node.js installed?): {e}"),
            format!("Não consegui rodar o npx (o Node.js está instalado?): {e}"),
            format!("No pude ejecutar npx (¿está instalado Node.js?): {e}")
        )
    })?;
    Server::attach(tree)
}

impl Server {
    /// Liga o JSON-RPC nos pipes de um processo já aberto e responde aos pedidos que o servidor faz ao cliente.
    fn attach(mut tree: Tree) -> Result<Arc<Self>, String> {
        let stdin = tree.stdin.take().ok_or("sem stdin")?;
        let stdout = tree.stdout.take().ok_or("sem stdout")?;
        let stderr = StderrTail::collect(&mut tree);
        let (rpc, mut incoming) = Rpc::spawn(stdin, stdout);

        // Notificações são ignoradas.
        let responder = rpc.clone();
        tokio::spawn(async move {
            while let Some(message) = incoming.recv().await {
                let Incoming::Request { id, method, .. } = message else { continue };
                let _ = match method.as_str() {
                    "ping" => responder.respond(id, json!({})).await,
                    "roots/list" => responder.respond(id, json!({ "roots": [] })).await,
                    _ => responder.respond_error(id, -32601, "Não suportado pelo OpenDoo").await,
                };
            }
        });
        Ok(Arc::new(Server { rpc, stderr, tree: Mutex::new(tree) }))
    }
}

async fn handshake(server: &Server) -> Result<(Value, Vec<Value>), String> {
    // O primeiro uso inclui o download do pacote pelo npx, por isso o prazo longo.
    let init = server
        .request(
            "initialize",
            json!({ "protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": { "name": "opendoo", "version": env!("CARGO_PKG_VERSION") } }),
            Duration::from_secs(240),
        )
        .await?;
    server.rpc.notify("notifications/initialized", Value::Null).await.map_err(|_| server.dead_message())?;
    let mut tools = vec![];
    let mut cursor: Option<String> = None;
    for _ in 0..20 {
        let params = match &cursor {
            Some(c) => json!({ "cursor": c }),
            None => json!({}),
        };
        let page = server.request("tools/list", params, Duration::from_secs(60)).await?;
        tools.extend(page.get("tools").and_then(Value::as_array).cloned().unwrap_or_default());
        cursor = page.get("nextCursor").and_then(Value::as_str).map(str::to_owned);
        if cursor.is_none() {
            break;
        }
    }
    Ok((init, tools))
}

#[tauri::command]
pub async fn mcp_start(app: AppHandle, hub: State<'_, McpHub>, spec: McpSpec) -> Result<StartInfo, String> {
    let gate = hub.starting.lock().map_err(|_| "estado travado")?.entry(spec.id.clone()).or_default().clone();
    let _starting = gate.lock().await;
    if let Some(running) = hub.servers.lock().await.get(&spec.id)
        && running.server.alive()
    {
        return Ok(running.info.clone());
    }
    let package = match spec.launch()? {
        Launch::Package { package, node } => {
            if let Some(problem) = node_problem(installed_node().await.as_deref(), node) {
                return Err(problem);
            }
            Some(package.to_owned())
        }
        Launch::Builtin { .. } => None,
    };
    let started = Instant::now();
    let (_, _, marker) = dirs(&app, &spec.id).await?;
    let first_run = package.is_some() && !tokio::fs::try_exists(&marker).await.unwrap_or(false);
    let server = spawn(&app, &spec).await?;
    let (init, tools) = match handshake(&server).await {
        Ok(ok) => ok,
        Err(e) => {
            server.kill();
            return Err(e);
        }
    };
    if let Some(package) = &package {
        let _ = tokio::fs::write(&marker, package).await;
    }
    let info = StartInfo {
        tools,
        instructions: init.get("instructions").and_then(Value::as_str).map(str::to_owned),
        server_name: init.pointer("/serverInfo/name").and_then(Value::as_str).map(str::to_owned),
        server_version: init.pointer("/serverInfo/version").and_then(Value::as_str).map(str::to_owned),
        ms: started.elapsed().as_millis() as u64,
        first_run,
    };
    hub.servers.lock().await.insert(spec.id.clone(), Running { server, info: info.clone() });
    Ok(info)
}

#[tauri::command]
pub async fn mcp_call(hub: State<'_, McpHub>, id: String, name: String, arguments: Value) -> Result<Value, String> {
    let server = hub.servers.lock().await.get(&id).map(|running| running.server.clone()).ok_or(tr!(
        "This tool isn't open.",
        "Esta ferramenta não está aberta.",
        "Esta herramienta no está abierta."
    ))?;
    let arguments = if arguments.is_object() { arguments } else { json!({}) };
    let result = server.request("tools/call", json!({ "name": name, "arguments": arguments }), Duration::from_secs(300)).await?;
    Ok(redact_tool_error(result))
}

/// Uma ferramenta que falhou responde com `isError` e o motivo em texto, que pode repetir a chave que ela recebeu. O
/// resultado de sucesso fica como veio: é o conteúdo que a pessoa pediu.
fn redact_tool_error(mut result: Value) -> Value {
    if result["isError"] == true
        && let Some(content) = result.get_mut("content").and_then(Value::as_array_mut)
    {
        for item in content {
            if let Some(redacted) = item.get("text").and_then(Value::as_str).map(crate::redact::redact) {
                item["text"] = Value::String(redacted);
            }
        }
    }
    result
}

#[tauri::command]
pub async fn mcp_stop(hub: State<'_, McpHub>, id: String) -> Result<(), String> {
    let Some(Running { server, .. }) = hub.servers.lock().await.remove(&id) else { return Ok(()) };
    server.kill();
    Ok(())
}

#[tauri::command]
pub async fn mcp_running(hub: State<'_, McpHub>) -> Result<Vec<String>, String> {
    Ok(hub.servers.lock().await.iter().filter(|(_, r)| r.server.alive()).map(|(id, _)| id.clone()).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Um MCP mínimo: lista ferramentas em duas páginas, ecoa, pergunta `roots/list` ao cliente e morre quando pedido.
    const FAKE_MCP: &str = r#"
const rl = require("readline").createInterface({ input: process.stdin });
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\n");
let waiting = null;
rl.on("line", line => {
  const m = JSON.parse(line);
  if (m.method === "initialize") send({ id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "teste", version: "1" } } });
  else if (m.method === "tools/list") send({ id: m.id, result: m.params && m.params.cursor ? { tools: [{ name: "b" }] } : { tools: [{ name: "a" }], nextCursor: "2" } });
  else if (m.method === "tools/call" && m.params.name === "eco") send({ id: m.id, result: { content: [{ type: "text", text: "eco " + m.params.arguments.x }] } });
  else if (m.method === "tools/call" && m.params.name === "raizes") { waiting = m.id; send({ id: 9999, method: "roots/list" }); }
  else if (m.method === "tools/call" && m.params.name === "morrer") throw new Error("falhou de propósito");
  else if (m.id === 9999 && !m.method) send({ id: waiting, result: m.result });
});
"#;

    /// O caminho de verdade (processo, pipes, JSON-RPC, stderr) com um MCP de mentira: não baixa nada.
    #[tokio::test]
    async fn talks_to_a_real_process() {
        if installed_node().await.is_none() {
            return;
        }
        let script = std::env::temp_dir().join(format!("opendoo-fake-mcp-{}.js", std::process::id()));
        std::fs::write(&script, FAKE_MCP).unwrap();
        let mut cmd = Command::new("node");
        cmd.arg(&script).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let server = Server::attach(Tree::spawn(&mut cmd).unwrap()).unwrap();
        let (init, tools) = handshake(&server).await.unwrap();
        assert_eq!(init["serverInfo"]["name"], "teste");
        assert_eq!(tools.iter().map(|t| t["name"].as_str().unwrap()).collect::<Vec<_>>(), ["a", "b"]);

        let call = |name: &str, args: Value| server.request("tools/call", json!({ "name": name, "arguments": args }), Duration::from_secs(10));
        assert_eq!(call("eco", json!({ "x": "oi" })).await.unwrap()["content"][0]["text"], "eco oi");
        assert_eq!(call("raizes", json!({})).await.unwrap(), json!({ "roots": [] }));

        let died = call("morrer", json!({})).await.unwrap_err();
        // A causa, não a pilha que o Node imprime depois dela.
        assert!(died.starts_with("The tool closed") && died.contains("Error: falhou de propósito"), "{died}");
        assert!(!died.contains("node:internal"), "{died}");
        assert!(!server.alive());
        let _ = std::fs::remove_file(script);
    }

    #[test]
    fn package_names() {
        for ok in [
            "agenticdisk",
            "@modelcontextprotocol/server-filesystem",
            "mcp-fetch-server@1.1.2",
            "open-meteo-mcp-server",
            "@ericthered926/duckduckgo-mcp-server@0.6.0",
        ] {
            assert!(valid_package(ok), "{ok}");
        }
        for bad in ["", "Agentic", "foo bar", "foo&calc", "@scope", "@/x", "../x", "x@", "x@1;rm"] {
            assert!(!valid_package(bad), "{bad}");
        }
    }

    fn spec(value: Value) -> McpSpec {
        serde_json::from_value(value).expect("spec")
    }

    #[test]
    fn specs_are_package_or_builtin() {
        assert_eq!(spec(json!({ "id": "pc", "builtin": "pc" })).launch(), Ok(Launch::Builtin { group: "pc" }));
        assert_eq!(spec(json!({ "id": "arquivos", "builtin": "files", "args": ["--read-only"] })).launch(), Ok(Launch::Builtin { group: "files" }));
        assert_eq!(
            spec(json!({ "id": "agenticdisk", "package": "agenticdisk@1.2.0", "node": 18, "args": ["mcp"] })).launch(),
            Ok(Launch::Package { package: "agenticdisk@1.2.0", node: 18 })
        );
        for bad in [
            json!({ "id": "x" }),
            json!({ "id": "x", "builtin": "pc", "package": "agenticdisk", "node": 18 }),
            json!({ "id": "x", "builtin": "shell" }),
            json!({ "id": "x", "builtin": "pc", "args": ["--outra-coisa"] }),
            json!({ "id": "x", "builtin": "pc", "env": { "path": "x" } }),
            json!({ "id": "X Y", "builtin": "pc" }),
            json!({ "id": "x", "package": "agenticdisk" }),
            json!({ "id": "x", "package": "foo&calc", "node": 18 }),
            json!({ "id": "x", "package": "agenticdisk", "node": 18, "args": ["a b"] }),
        ] {
            assert!(spec(bad.clone()).launch().is_err(), "{bad}");
        }
        let (exe, args) = builtin_command("net", &["--read-only".into()]).unwrap();
        assert!(exe.is_file());
        assert_eq!(args, ["--mcp", "net", "--read-only", "--lang", "en"]);
    }

    #[test]
    fn args_and_placeholders() {
        assert!(valid_arg("mcp") && valid_arg("{downloads}") && valid_arg("--port=3000") && valid_arg("--read-only"));
        assert!(!valid_arg("a b") && !valid_arg("x&y") && !valid_arg("\"q\"") && !valid_arg("%PATH%"));
        assert!(!valid_env_key("path") && valid_env_key("AGENTICDISK_HOME") && valid_env_key("DDG_MAX_RESULTS"));
    }

    /// Variáveis que trocam o programa que roda (ou o que ele carrega) nunca passam, mesmo bem escritas.
    #[test]
    fn env_is_an_allow_list() {
        for bad in [
            "NODE_OPTIONS",
            "NODE_PATH",
            "PATH",
            "PATHEXT",
            "COMSPEC",
            "NPM_CONFIG_PREFIX",
            "npm_config_registry",
            "PYTHONPATH",
            "PYTHONSTARTUP",
            "LD_PRELOAD",
            "OUTRA",
        ] {
            assert!(!valid_env_key(bad), "{bad}");
            let err = spec(json!({ "id": "x", "package": "agenticdisk", "node": 18, "env": HashMap::from([(bad, "x")]) })).launch().unwrap_err();
            assert!(err.contains(bad), "{err}");
        }
        assert!(spec(json!({ "id": "x", "package": "agenticdisk", "node": 18, "env": { "AGENTICDISK_HOME": "{data}" } })).launch().is_ok());
    }

    #[test]
    fn tool_errors_are_redacted() {
        let failed = json!({ "isError": true, "content": [{ "type": "text", "text": "401: token=abc123 inválido" }] });
        assert_eq!(redact_tool_error(failed)["content"][0]["text"], "401: token=[hidden] inválido");
        let ok = json!({ "content": [{ "type": "text", "text": "token=abc123" }] });
        assert_eq!(redact_tool_error(ok.clone()), ok);
    }

    #[test]
    fn npx_requests() {
        assert_eq!(run_npx(&["calc".into()]), 2);
        assert_eq!(run_npx(&["-y".into(), "foo&calc".into()]), 2);
        let (program, args) = npx_command("agenticdisk@1.2.0", ["mcp".to_owned()]).unwrap();
        if cfg!(windows) {
            assert!(program.ends_with(".exe"), "{program}");
            assert_eq!(args, ["--npx", "-y", "agenticdisk@1.2.0", "mcp"]);
        } else {
            assert_eq!((program.as_str(), args.as_slice()), ("npx", &["-y".to_owned(), "agenticdisk@1.2.0".into(), "mcp".into()][..]));
        }
    }

    #[test]
    fn node_requirement() {
        assert_eq!(node_major("v22.23.4\r\n"), Some(22));
        assert_eq!(node_major("22.23.4"), None);
        assert!(node_problem(Some("v24.0.0"), 24).is_none() && node_problem(Some("v26.1.0"), 24).is_none());
        let old = node_problem(Some("v22.23.4"), 24).expect("Node antigo");
        assert!(old.contains("version 24 or newer") && old.contains("has Node.js 22.23.4") && old.contains("https://nodejs.org"), "{old}");
        let missing = node_problem(None, 18).expect("sem Node");
        assert!(missing.contains("isn't installed") && missing.contains("https://nodejs.org"), "{missing}");
        assert!(!old.contains("MCP") && !missing.contains("MCP"));
        // Resposta que não dá para ler não barra ninguém: o npx tenta.
        assert!(node_problem(Some("esquisito"), 24).is_none());
    }

    /// Lê o Node.js deste computador: `cargo test --lib real_node -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn real_node() {
        let version = tauri::async_runtime::block_on(installed_node());
        println!("node --version: {version:?}");
        for required in [18, 22, 24] {
            println!("  pede {required}: {}", node_problem(version.as_deref(), required).unwrap_or_else(|| "serve".into()));
        }
        assert!(version.is_some_and(|v| node_major(&v).is_some()));
    }

    #[test]
    fn placeholders_follow_the_real_folders() {
        let home = PathBuf::from("C:/Users/me");
        let folders = Folders {
            data: PathBuf::from("C:/d"),
            downloads: home.join("Downloads"),
            documents: home.join("OneDrive").join("Documentos"),
            desktop: home.join("OneDrive").join("Desktop"),
            home,
        };
        assert!(expand("{downloads}", &folders).ends_with("Downloads"));
        assert!(expand("{documents}", &folders).ends_with("Documentos") && expand("{documents}", &folders).contains("OneDrive"));
        assert!(expand("{desktop}", &folders).contains("OneDrive"));
        assert_eq!(expand("--dir={data}", &folders), "--dir=C:/d");
        assert_eq!(expand("{home}", &folders), "C:/Users/me");
    }
}
