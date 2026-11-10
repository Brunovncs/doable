//! Cliente MCP (Model Context Protocol) por stdio.
//!
//! O agente local "instala" um MCP pedindo ao Rust para rodá-lo com `npx -y <pacote>`. O Doable usa um cache npm
//! e uma pasta de dados só dele, então um MCP instalado pelo Doable não reaproveita nada que outro programa já
//! tenha baixado neste computador. O webview não escolhe o comando: só nome de pacote e argumentos validados.

use std::{
    collections::{HashMap, VecDeque},
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, Command},
    sync::oneshot,
};

const PROTOCOL: &str = "2025-06-18";

type Reply = Result<Value, String>;

struct Server {
    stdin: tokio::sync::Mutex<ChildStdin>,
    pending: Mutex<HashMap<u64, oneshot::Sender<Reply>>>,
    next_id: AtomicU64,
    stderr: Mutex<VecDeque<String>>,
    alive: AtomicBool,
    pid: Option<u32>,
    child: tokio::sync::Mutex<Child>,
}

/// Um MCP que terminou o handshake. Só entra no mapa pronto para uso; se o processo morrer depois, `server.alive`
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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpSpec {
    pub id: String,
    pub package: String,
    /// Versão principal mínima do Node.js, a que o pacote declara em `engines`.
    pub node: u32,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StartInfo {
    pub tools: Vec<Value>,
    pub instructions: Option<String>,
    pub server_name: Option<String>,
    pub server_version: Option<String>,
    pub ms: u64,
    /// Primeira vez que o Doable roda este MCP: o npx baixou o pacote agora.
    pub first_run: bool,
}

fn valid_id(id: &str) -> bool {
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

fn valid_env_key(k: &str) -> bool {
    !k.is_empty()
        && k.len() <= 40
        && k.chars().next().is_some_and(|c| c.is_ascii_uppercase())
        && k.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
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
    fn of(app: &AppHandle, data: PathBuf) -> Self {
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
/// O npx só avisa e roda assim mesmo. O Doable para antes: um MCP que move arquivos não deve rodar num Node que o
/// autor do pacote não cobre, e "atualize o Node.js" é um erro que a pessoa consegue resolver.
pub fn node_problem(installed: Option<&str>, required: u32) -> Option<String> {
    let need = format!("Este MCP precisa do Node.js {required} ou mais novo");
    let Some(version) = installed else {
        return Some(format!("{need}, e não achei o Node.js neste computador. Instale a versão LTS em https://nodejs.org e tente de novo."));
    };
    let have = version.trim().trim_start_matches('v');
    (node_major(version)? < required)
        .then(|| format!("{need}, e este computador tem o {have}. Atualize para a versão LTS em https://nodejs.org e tente de novo."))
}

/// O que `node --version` responde neste computador, ou `None` se não há Node.js no PATH.
async fn installed_node() -> Option<String> {
    let mut cmd = Command::new("node");
    cmd.arg("--version").stdin(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let out = tokio::time::timeout(Duration::from_secs(15), cmd.output()).await.ok()?.ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_owned())
}

impl Server {
    async fn request(&self, method: &str, params: Value, timeout: Duration) -> Reply {
        if !self.alive.load(Ordering::SeqCst) {
            return Err(self.dead_message());
        }
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (tx, rx) = oneshot::channel();
        self.pending.lock().map_err(|_| "estado travado")?.insert(id, tx);
        self.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })).await?;
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(reply)) => reply,
            Ok(Err(_)) => Err(self.dead_message()),
            Err(_) => {
                self.pending.lock().ok().map(|mut p| p.remove(&id));
                Err(format!("O MCP não respondeu em {} s ({method}).", timeout.as_secs()))
            }
        }
    }

    async fn send(&self, msg: Value) -> Result<(), String> {
        let mut line = serde_json::to_vec(&msg).map_err(|e| e.to_string())?;
        line.push(b'\n');
        let mut stdin = self.stdin.lock().await;
        stdin.write_all(&line).await.map_err(|e| format!("Não consegui falar com o MCP: {e}"))?;
        stdin.flush().await.map_err(|e| e.to_string())
    }

    fn dead_message(&self) -> String {
        let tail: Vec<String> = self.stderr.lock().map(|s| s.iter().rev().take(6).rev().cloned().collect()).unwrap_or_default();
        if tail.is_empty() { "O MCP fechou sem explicar o motivo.".into() } else { format!("O MCP fechou: {}", tail.join(" | ")) }
    }

    fn fail_all(&self) {
        let message = self.dead_message();
        if let Ok(mut pending) = self.pending.lock() {
            for (_, tx) in pending.drain() {
                let _ = tx.send(Err(message.clone()));
            }
        }
    }
}

fn kill_tree(pid: Option<u32>) {
    #[cfg(windows)]
    if let Some(pid) = pid {
        use std::os::windows::process::CommandExt;
        // O npx abre o node como filho: sem /T sobraria um processo órfão.
        let _ = std::process::Command::new("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).creation_flags(0x0800_0000).output();
    }
    #[cfg(not(windows))]
    let _ = pid;
}

/// Os MCPs morrem junto com o Doable, mesmo quando ele não sai pelo caminho normal: o updater encerra o processo
/// para instalar a versão nova, e o instalador fecha o app à força. Sem isso o node ficaria rodando sozinho e
/// prenderia os arquivos da pasta de dados.
#[cfg(windows)]
mod job {
    use std::{ffi::c_void, sync::OnceLock};

    use windows::{
        Win32::{
            Foundation::HANDLE,
            System::JobObjects::{
                AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
                JobObjectExtendedLimitInformation, SetInformationJobObject,
            },
        },
        core::PCWSTR,
    };

    struct Job(HANDLE);
    // O handle só é lido depois de criado, e o Windows aceita usá-lo de qualquer thread.
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    static JOB: OnceLock<Option<Job>> = OnceLock::new();

    /// Põe o processo no job do Doable. O handle do job fica aberto até o app acabar; quando o Windows o fecha,
    /// encerra tudo o que está dentro, inclusive o node que o npx abriu depois (filhos herdam o job).
    pub fn adopt(process: *mut c_void) {
        let job = JOB.get_or_init(|| unsafe {
            let job = CreateJobObjectW(None, PCWSTR::null()).ok()?;
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32;
            SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const c_void, size).ok()?;
            Some(Job(job))
        });
        if let Some(job) = job {
            unsafe {
                let _ = AssignProcessToJobObject(job.0, HANDLE(process));
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use std::os::windows::io::AsRawHandle;

        use windows::{
            Win32::{Foundation::HANDLE, System::JobObjects::IsProcessInJob},
            core::BOOL,
        };

        #[test]
        fn adopted_process_joins_the_job() {
            let mut child = std::process::Command::new("cmd").args(["/c", "ping -n 30 127.0.0.1 >nul"]).spawn().expect("cmd");
            super::adopt(child.as_raw_handle());
            let job = super::JOB.get().and_then(Option::as_ref).expect("job criado");
            let mut inside = BOOL(0);
            unsafe { IsProcessInJob(HANDLE(child.as_raw_handle()), Some(job.0), &mut inside) }.expect("IsProcessInJob");
            let _ = child.kill();
            assert!(inside.as_bool());
        }
    }
}

impl McpHub {
    /// Fecha todos os MCPs. Usado quando o app sai.
    pub fn stop_all_blocking(&self) {
        if let Ok(servers) = self.servers.try_lock() {
            for running in servers.values() {
                kill_tree(running.server.pid);
            }
        }
    }
}

fn dirs(app: &AppHandle, id: &str) -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let base = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("mcp");
    let cache = base.join("npm-cache");
    let data = base.join("data").join(id);
    let marker = base.join("installed").join(id);
    for d in [&cache, &data, &base.join("installed")] {
        std::fs::create_dir_all(d).map_err(|e| format!("Não consegui criar {}: {e}", d.display()))?;
    }
    Ok((cache, data, marker))
}

async fn spawn(app: &AppHandle, spec: &McpSpec) -> Result<Arc<Server>, String> {
    if !valid_id(&spec.id) || !valid_package(&spec.package) {
        return Err("MCP inválido.".into());
    }
    if let Some(bad) = spec.args.iter().find(|a| !valid_arg(a)) {
        return Err(format!("Argumento não permitido: {bad}"));
    }
    if let Some((k, _)) = spec.env.iter().find(|(k, v)| !valid_env_key(k) || !valid_arg(v)) {
        return Err(format!("Variável de ambiente não permitida: {k}"));
    }
    let (cache, data, _) = dirs(app, &spec.id)?;
    let folders = Folders::of(app, data);

    let program = if cfg!(windows) { "npx.cmd" } else { "npx" };
    let mut cmd = Command::new(program);
    cmd.arg("-y").arg(&spec.package);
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
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    for (k, v) in &spec.env {
        cmd.env(k, expand(v, &folders));
    }
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);

    let mut child = cmd.spawn().map_err(|e| format!("Não consegui rodar o npx (o Node.js está instalado?): {e}"))?;
    // Logo depois de criar: o cmd do npx leva bem mais que isso para abrir o node, que então já nasce no job.
    #[cfg(windows)]
    if let Some(handle) = child.raw_handle() {
        job::adopt(handle);
    }
    let stdin = child.stdin.take().ok_or("sem stdin")?;
    let stdout = child.stdout.take().ok_or("sem stdout")?;
    let stderr = child.stderr.take().ok_or("sem stderr")?;
    let server = Arc::new(Server {
        stdin: tokio::sync::Mutex::new(stdin),
        pending: Mutex::new(HashMap::new()),
        next_id: AtomicU64::new(1),
        stderr: Mutex::new(VecDeque::new()),
        alive: AtomicBool::new(true),
        pid: child.id(),
        child: tokio::sync::Mutex::new(child),
    });

    let reader = server.clone();
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let Ok(msg) = serde_json::from_str::<Value>(&line) else { continue };
            handle_message(&reader, msg).await;
        }
        reader.alive.store(false, Ordering::SeqCst);
        reader.fail_all();
    });
    let errs = server.clone();
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if let Ok(mut tail) = errs.stderr.lock() {
                tail.push_back(line.chars().take(300).collect());
                while tail.len() > 40 {
                    tail.pop_front();
                }
            }
        }
    });
    Ok(server)
}

async fn handle_message(server: &Server, msg: Value) {
    let id = msg.get("id").cloned();
    if let Some(method) = msg.get("method").and_then(Value::as_str) {
        // Pedido do servidor para o cliente. Notificações (sem id) são ignoradas.
        let Some(id) = id else { return };
        let reply = match method {
            "ping" => json!({ "jsonrpc": "2.0", "id": id, "result": {} }),
            "roots/list" => json!({ "jsonrpc": "2.0", "id": id, "result": { "roots": [] } }),
            _ => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Não suportado pelo Doable" } }),
        };
        let _ = server.send(reply).await;
        return;
    }
    let Some(n) = id.as_ref().and_then(Value::as_u64) else { return };
    let Some(tx) = server.pending.lock().ok().and_then(|mut p| p.remove(&n)) else { return };
    let reply = match msg.get("error") {
        Some(err) => Err(err.get("message").and_then(Value::as_str).unwrap_or("erro do MCP").to_owned()),
        None => Ok(msg.get("result").cloned().unwrap_or(Value::Null)),
    };
    let _ = tx.send(reply);
}

async fn handshake(server: &Server) -> Result<(Value, Vec<Value>), String> {
    // O primeiro uso inclui o download do pacote pelo npx, por isso o prazo longo.
    let init = server
        .request(
            "initialize",
            json!({ "protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": { "name": "doable", "version": env!("CARGO_PKG_VERSION") } }),
            Duration::from_secs(240),
        )
        .await?;
    server.send(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" })).await?;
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
        && running.server.alive.load(Ordering::SeqCst)
    {
        return Ok(running.info.clone());
    }
    if let Some(problem) = node_problem(installed_node().await.as_deref(), spec.node) {
        return Err(problem);
    }
    let started = Instant::now();
    let (_, _, marker) = dirs(&app, &spec.id)?;
    let first_run = !marker.exists();
    let server = spawn(&app, &spec).await?;
    let (init, tools) = match handshake(&server).await {
        Ok(ok) => ok,
        Err(e) => {
            kill_tree(server.pid);
            let _ = server.child.lock().await.kill().await;
            return Err(e);
        }
    };
    let _ = std::fs::write(&marker, &spec.package);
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
    let server = hub.servers.lock().await.get(&id).map(|running| running.server.clone()).ok_or("Este MCP não está rodando.")?;
    let arguments = if arguments.is_object() { arguments } else { json!({}) };
    server.request("tools/call", json!({ "name": name, "arguments": arguments }), Duration::from_secs(300)).await
}

#[tauri::command]
pub async fn mcp_stop(hub: State<'_, McpHub>, id: String) -> Result<(), String> {
    let Some(Running { server, .. }) = hub.servers.lock().await.remove(&id) else { return Ok(()) };
    kill_tree(server.pid);
    let _ = server.child.lock().await.kill().await;
    Ok(())
}

#[tauri::command]
pub async fn mcp_running(hub: State<'_, McpHub>) -> Result<Vec<String>, String> {
    Ok(hub.servers.lock().await.iter().filter(|(_, r)| r.server.alive.load(Ordering::SeqCst)).map(|(id, _)| id.clone()).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn args_and_placeholders() {
        assert!(valid_arg("mcp") && valid_arg("{downloads}") && valid_arg("--port=3000") && valid_arg("--read-only"));
        assert!(!valid_arg("a b") && !valid_arg("x&y") && !valid_arg("\"q\"") && !valid_arg("%PATH%"));
        assert!(!valid_env_key("path") && valid_env_key("AGENTICDISK_HOME") && valid_env_key("DDG_MAX_RESULTS"));
    }

    #[test]
    fn node_requirement() {
        assert_eq!(node_major("v22.23.4\r\n"), Some(22));
        assert_eq!(node_major("22.23.4"), None);
        assert!(node_problem(Some("v24.0.0"), 24).is_none() && node_problem(Some("v26.1.0"), 24).is_none());
        let old = node_problem(Some("v22.23.4"), 24).expect("Node antigo");
        assert!(old.contains("Node.js 24") && old.contains("tem o 22.23.4"), "{old}");
        assert!(node_problem(None, 18).expect("sem Node").contains("não achei o Node.js"));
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
