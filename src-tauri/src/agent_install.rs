//! Instalar um agente pelo próprio OpenDoo, para quem nunca abriu um terminal.
//!
//! Baixa o programa oficial, na versão mais nova, direto da fonte do fabricante, e confere o arquivo antes de usar:
//! - npm (Claude Code, Codex, Copilot, OpenCode): o pacote da plataforma, com o sha512 que o registro publica;
//! - GitHub (Antigravity): o arquivo da release, com o sha256 que o GitHub publica;
//! - Cursor: o endereço do registro ACP, só em `downloads.cursor.com` e por HTTPS. A Cursor não publica um hash (nem o
//!   registro ACP, que só traz `archive`, `cmd` e `args`), então o que confere o arquivo é o HTTPS do domínio dela, com
//!   redirecionamentos só para os domínios esperados (`ALLOWED_HOSTS`).
//!
//! Todo download tem teto de tamanho (`MAX_DOWNLOAD`) e o pacote aberto também (`MAX_UNPACKED`).
//!
//! Fica numa pasta do OpenDoo (`<dados do app>/agents/<id>/<versão>`), sem mexer no PATH nem numa instalação que a pessoa
//! já tenha: quando existe uma, o OpenDoo usa ela. O login continua sendo do próprio programa, como sempre.

use std::{
    collections::HashMap,
    fs::File,
    path::{Component, Path, PathBuf},
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::Engine;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256, Sha512};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tokio::{io::AsyncWriteExt, sync::Notify};

use crate::agents::{self, AgentId};

const MANIFEST: &str = "current.json";
const STAGING_PREFIX: &str = ".download-";
const NPM: &str = "https://registry.npmjs.org";
const CURSOR_REGISTRY: &str = "https://raw.githubusercontent.com/agentclientprotocol/registry/main/cursor/agent.json";
const METADATA_TIMEOUT: Duration = Duration::from_secs(30);
/// Folga além do tamanho do download e do programa aberto.
const SPACE_MARGIN: u64 = 300 * 1024 * 1024;
/// O maior download aceito. Os agentes de hoje vêm com 50 a 250 MB; muito além disso é erro do servidor ou ataque.
const MAX_DOWNLOAD: u64 = 800 * 1024 * 1024;
/// O maior pacote aberto aceito: um arquivo pequeno que abre em gigabytes (zip bomb) para no meio.
const MAX_UNPACKED: u64 = 3 * 1024 * 1024 * 1024;
/// Os únicos domínios de onde o OpenDoo baixa, inclusive depois de um redirecionamento (o GitHub manda os arquivos das
/// releases para `*.githubusercontent.com`).
const ALLOWED_HOSTS: &[&str] = &["registry.npmjs.org", "api.github.com", "github.com", "downloads.cursor.com"];
const ALLOWED_HOST_SUFFIXES: &[&str] = &[".githubusercontent.com"];

static ROOT: OnceLock<PathBuf> = OnceLock::new();

/// A pasta dos agentes instalados pelo OpenDoo. Chamado uma vez, ao abrir o app.
pub fn init(app: &AppHandle) {
    if let Ok(dir) = app.path().app_local_data_dir() {
        let _ = ROOT.set(dir.join("agents"));
    }
}

fn root() -> Result<&'static PathBuf, String> {
    ROOT.get().ok_or_else(|| {
        tr!("OpenDoo's folder isn't available.", "A pasta do OpenDoo não está disponível.", "La carpeta de OpenDoo no está disponible.").to_owned()
    })
}

// ---------- A cópia instalada ----------

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: String,
    /// A pasta da versão, dentro de `agents/<id>`.
    dir: String,
    /// O executável, relativo a `dir`, com `/`.
    executable: String,
    /// Pastas que o programa espera no PATH (o Codex procura o `rg.exe` dele assim).
    #[serde(default)]
    path_dirs: Vec<String>,
    source: String,
    /// `sha512-…` (npm) ou `sha256:…` do arquivo baixado.
    digest: String,
}

pub struct Managed {
    pub exe: PathBuf,
    pub path_dirs: Vec<PathBuf>,
    pub version: String,
}

/// A cópia do agente que o OpenDoo instalou, se houver e ainda estiver inteira.
pub fn managed(id: AgentId) -> Option<Managed> {
    let base = ROOT.get()?.join(id.slug());
    let manifest: Manifest = serde_json::from_slice(&std::fs::read(base.join(MANIFEST)).ok()?).ok()?;
    if !is_relative_inside(&manifest.dir) || !is_relative_inside(&manifest.executable) || manifest.path_dirs.iter().any(|d| !is_relative_inside(d)) {
        return None;
    }
    let dir = base.join(&manifest.dir);
    let exe = dir.join(&manifest.executable);
    exe.is_file().then(|| Managed { exe, path_dirs: manifest.path_dirs.iter().map(|d| dir.join(d)).collect(), version: manifest.version })
}

/// Um caminho relativo que não sai da pasta (sem `..`, sem raiz, sem unidade).
fn is_relative_inside(path: &str) -> bool {
    !path.is_empty() && Path::new(path).components().all(|c| matches!(c, Component::Normal(_)))
}

// ---------- De onde baixar ----------

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Arch {
    X64,
    Arm64,
}

impl Arch {
    fn current() -> Result<Self, String> {
        if !cfg!(windows) {
            return Err(tr!(
                "For now, OpenDoo can install agents only on Windows. Use the install command.",
                "Por enquanto o OpenDoo instala os agentes só no Windows. Use o comando de instalação.",
                "Por ahora, OpenDoo instala los agentes solo en Windows. Usa el comando de instalación."
            )
            .into());
        }
        match std::env::consts::ARCH {
            "x86_64" => Ok(Self::X64),
            "aarch64" => Ok(Self::Arm64),
            other => Err(tr!(
                format!("This computer ({other}) has no ready-made version of this program."),
                format!("Este computador ({other}) não tem uma versão pronta deste programa."),
                format!("Esta computadora ({other}) no tiene una versión lista de este programa.")
            )),
        }
    }

    fn npm(self) -> &'static str {
        match self {
            Self::X64 => "x64",
            Self::Arm64 => "arm64",
        }
    }

    fn rust(self) -> &'static str {
        match self {
            Self::X64 => "x86_64",
            Self::Arm64 => "aarch64",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Expected {
    Sha512(Vec<u8>),
    Sha256(Vec<u8>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Archive {
    /// Pacote do npm: um .tgz com tudo dentro de `package/`.
    NpmTgz,
    Zip,
}

#[derive(Debug)]
struct Artifact {
    version: String,
    url: String,
    /// `None` só para quem não publica hash (Cursor): aí vale o HTTPS do domínio oficial.
    expected: Option<Expected>,
    /// Tamanho do download, quando a fonte informa.
    size: Option<u64>,
    /// Tamanho depois de aberto, quando a fonte informa.
    unpacked: Option<u64>,
    archive: Archive,
    /// Nomes do executável, em ordem de preferência.
    exe_names: &'static [&'static str],
    /// Pastas que vão no PATH do programa, procuradas pelo nome.
    path_dirs: &'static [&'static str],
    source: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("OpenDoo/", env!("CARGO_PKG_VERSION")))
        // Vale também para os redirecionamentos (o GitHub manda para outro domínio). O Cursor não publica hash, então
        // o HTTPS é tudo o que confere o arquivo dele.
        .https_only(true)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 10 {
                attempt.error(tr!("too many redirects", "redirecionamentos demais", "demasiadas redirecciones"))
            } else if attempt.url().host_str().is_some_and(allowed_host) {
                attempt.follow()
            } else {
                attempt.error(tr!(
                    "redirect to a domain that isn't the maker's",
                    "redirecionamento para um domínio que não é do fabricante",
                    "redirección a un dominio que no es del fabricante"
                ))
            }
        }))
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| {
            tr!(format!("Couldn't prepare the download: {e}"), format!("Não consegui preparar o download: {e}"), format!("No pude preparar la descarga: {e}"))
        })
}

fn allowed_host(host: &str) -> bool {
    ALLOWED_HOSTS.contains(&host) || ALLOWED_HOST_SUFFIXES.iter().any(|s| host.ends_with(s))
}

async fn get_json(client: &reqwest::Client, url: &str, accept: Option<&str>) -> Result<Value, String> {
    let mut request = client.get(url).timeout(METADATA_TIMEOUT);
    if let Some(accept) = accept {
        request = request.header(reqwest::header::ACCEPT, accept);
    }
    let resp = request.send().await.map_err(network_error)?;
    let status = resp.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            403 | 429 => tr!(
                "The maker's server asked us to wait a bit. Try again in a few minutes.",
                "O servidor do fabricante pediu para esperar um pouco. Tente de novo em alguns minutos.",
                "El servidor del fabricante pidió esperar un poco. Inténtalo de nuevo en unos minutos."
            )
            .into(),
            404 => tr!(
                "The maker has no version for this computer.",
                "O fabricante não tem uma versão para este computador.",
                "El fabricante no tiene una versión para esta computadora."
            )
            .into(),
            code => tr!(
                format!("The maker's server answered {code}. Try again later."),
                format!("O servidor do fabricante respondeu {code}. Tente de novo mais tarde."),
                format!("El servidor del fabricante respondió {code}. Inténtalo de nuevo más tarde.")
            ),
        });
    }
    resp.json::<Value>().await.map_err(|_| {
        tr!(
            "The maker's server replied in an unexpected format.",
            "A resposta do servidor do fabricante veio num formato inesperado.",
            "La respuesta del servidor del fabricante llegó en un formato inesperado."
        )
        .to_owned()
    })
}

fn network_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        tr!(
            "The connection got too slow. Check the internet and try again.",
            "A conexão ficou lenta demais. Confira a internet e tente de novo.",
            "La conexión se volvió demasiado lenta. Revisa la conexión a internet e inténtalo de nuevo."
        )
        .into()
    } else if e.is_connect() {
        tr!(
            "Couldn't connect. Check the internet and try again.",
            "Não consegui conectar. Confira a internet e tente de novo.",
            "No pude conectarme. Revisa la conexión a internet e inténtalo de nuevo."
        )
        .into()
    } else {
        tr!(
            format!("The connection dropped during the download. Try again. ({e})"),
            format!("A conexão caiu no meio do download. Tente de novo. ({e})"),
            format!("La conexión se cayó en medio de la descarga. Inténtalo de nuevo. ({e})")
        )
    }
}

async fn resolve(client: &reqwest::Client, id: AgentId, arch: Arch) -> Result<Artifact, String> {
    let a = arch.npm();
    match id {
        AgentId::ClaudeCode => npm(client, &format!("@anthropic-ai/claude-code-win32-{a}"), "latest", &["claude.exe"], &[]).await,
        AgentId::Codex => {
            // As versões por plataforma ficam no próprio pacote `@openai/codex`, como `<versão>-win32-x64`.
            let latest = get_json(client, &format!("{NPM}/@openai%2fcodex/latest"), None).await?;
            let version = latest["version"].as_str().filter(|v| valid_version(v)).ok_or(tr!(
                "npm didn't report the Codex version.",
                "O npm não informou a versão do Codex.",
                "npm no informó la versión de Codex."
            ))?;
            let mut artifact = npm(client, "@openai/codex", &format!("{version}-win32-{a}"), &["codex.exe"], &["codex-path"]).await?;
            artifact.version = version.to_owned();
            Ok(artifact)
        }
        AgentId::Copilot => npm(client, &format!("@github/copilot-win32-{a}"), "latest", &["copilot.exe"], &[]).await,
        AgentId::Opencode => npm(client, &format!("opencode-windows-{a}"), "latest", &["opencode.exe"], &[]).await,
        AgentId::Antigravity => {
            github(client, "google-antigravity/antigravity-cli", &format!("agy_cli_windows_{a}.zip"), &["agy.exe", "antigravity.exe"]).await
        }
        AgentId::Cursor => cursor(client, arch).await,
    }
}

async fn npm(
    client: &reqwest::Client,
    package: &str,
    version: &str,
    exe_names: &'static [&'static str],
    path_dirs: &'static [&'static str],
) -> Result<Artifact, String> {
    let meta = get_json(client, &format!("{NPM}/{}/{version}", package.replace('/', "%2f")), None).await?;
    let version = meta["version"].as_str().filter(|v| valid_version(v)).ok_or(tr!(
        "npm didn't report the version.",
        "O npm não informou a versão.",
        "npm no informó la versión."
    ))?;
    let url = meta.pointer("/dist/tarball").and_then(Value::as_str).ok_or(tr!(
        "npm didn't report the package address.",
        "O npm não informou o endereço do pacote.",
        "npm no informó la dirección del paquete."
    ))?;
    require_host(url, &["registry.npmjs.org"])?;
    let integrity = meta.pointer("/dist/integrity").and_then(Value::as_str).ok_or(tr!(
        "npm didn't publish the package hash.",
        "O npm não publicou o hash do pacote.",
        "npm no publicó el hash del paquete."
    ))?;
    Ok(Artifact {
        version: version.to_owned(),
        url: url.to_owned(),
        expected: Some(parse_integrity(integrity)?),
        size: None,
        unpacked: meta.pointer("/dist/unpackedSize").and_then(Value::as_u64),
        archive: Archive::NpmTgz,
        exe_names,
        path_dirs,
        source: format!("npm {package}@{version}"),
    })
}

async fn github(client: &reqwest::Client, repo: &str, asset: &str, exe_names: &'static [&'static str]) -> Result<Artifact, String> {
    let release = get_json(client, &format!("https://api.github.com/repos/{repo}/releases/latest"), Some("application/vnd.github+json")).await?;
    let tag =
        release["tag_name"].as_str().ok_or(tr!("GitHub didn't report the version.", "O GitHub não informou a versão.", "GitHub no informó la versión."))?;
    let version = tag.trim_start_matches('v');
    if !valid_version(version) {
        return Err(tr!(
            "GitHub reported an odd version. Try again later.",
            "O GitHub informou uma versão estranha. Tente de novo mais tarde.",
            "GitHub informó una versión extraña. Inténtalo de nuevo más tarde."
        )
        .into());
    }
    let found = release["assets"].as_array().and_then(|list| list.iter().find(|a| a["name"] == asset)).ok_or(tr!(
        "This version has no file for this computer.",
        "Esta versão não tem um arquivo para este computador.",
        "Esta versión no tiene un archivo para esta computadora."
    ))?;
    let url = found["browser_download_url"].as_str().ok_or(tr!(
        "GitHub didn't report the file address.",
        "O GitHub não informou o endereço do arquivo.",
        "GitHub no informó la dirección del archivo."
    ))?;
    require_host(url, &["github.com"])?;
    let digest = found["digest"].as_str().ok_or(tr!(
        "GitHub didn't publish the file hash, so I won't install it.",
        "O GitHub não publicou o hash do arquivo, então não instalo.",
        "GitHub no publicó el hash del archivo, así que no lo instalo."
    ))?;
    Ok(Artifact {
        version: version.to_owned(),
        url: url.to_owned(),
        expected: Some(parse_github_digest(digest)?),
        size: found["size"].as_u64(),
        unpacked: None,
        archive: Archive::Zip,
        exe_names,
        path_dirs: &[],
        source: format!("github {repo} {tag}"),
    })
}

async fn cursor(client: &reqwest::Client, arch: Arch) -> Result<Artifact, String> {
    let entry = get_json(client, CURSOR_REGISTRY, None).await?;
    let version = entry["version"].as_str().filter(|v| valid_version(v)).ok_or(tr!(
        "The registry didn't report the Cursor version.",
        "O registro não informou a versão do Cursor.",
        "El registro no informó la versión de Cursor."
    ))?;
    let key = format!("windows-{}", arch.rust());
    let url = entry.pointer(&format!("/distribution/binary/{key}/archive")).and_then(Value::as_str).ok_or(tr!(
        "Cursor has no version for this computer.",
        "O Cursor não tem uma versão para este computador.",
        "Cursor no tiene una versión para esta computadora."
    ))?;
    require_host(url, &["downloads.cursor.com"])?;
    if !url.ends_with(".zip") {
        return Err(tr!(
            "Cursor changed the download format. Use the install page.",
            "O Cursor mudou o formato do download. Use a página de instalação.",
            "Cursor cambió el formato de la descarga. Usa la página de instalación."
        )
        .into());
    }
    Ok(Artifact {
        version: version.to_owned(),
        url: url.to_owned(),
        expected: None,
        size: None,
        unpacked: None,
        archive: Archive::Zip,
        exe_names: &["cursor-agent.cmd"],
        path_dirs: &[],
        source: format!("cursor {version}"),
    })
}

/// Só `https`, e só no domínio do fabricante.
fn require_host(url: &str, hosts: &[&str]) -> Result<(), String> {
    let parsed =
        url::Url::parse(url).map_err(|_| tr!("Invalid download address.", "Endereço de download inválido.", "Dirección de descarga no válida.").to_owned())?;
    if parsed.scheme() == "https" && parsed.host_str().is_some_and(|h| hosts.contains(&h)) {
        Ok(())
    } else {
        Err(tr!(
            format!("The download address isn't the maker's ({url}). I won't install it."),
            format!("O endereço de download não é do fabricante ({url}). Não instalo."),
            format!("La dirección de descarga no es del fabricante ({url}). No lo instalo.")
        ))
    }
}

/// Uma versão vira nome de pasta: só letras, números, `.`, `-` e `+`.
fn valid_version(v: &str) -> bool {
    !v.is_empty() && v.len() <= 64 && v.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '+')) && !v.starts_with('.')
}

fn parse_integrity(integrity: &str) -> Result<Expected, String> {
    // O npm pode listar mais de um hash separado por espaço; vale o sha512.
    let b64 = integrity.split_whitespace().find_map(|h| h.strip_prefix("sha512-")).ok_or(tr!(
        "npm didn't publish a sha512 for the package.",
        "O npm não publicou um sha512 do pacote.",
        "npm no publicó un sha512 del paquete."
    ))?;
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| {
        tr!("The hash npm published is unreadable.", "O hash publicado pelo npm está ilegível.", "El hash que publicó npm es ilegible.").to_owned()
    })?;
    if bytes.len() != 64 {
        return Err(tr!("The hash npm published is unreadable.", "O hash publicado pelo npm está ilegível.", "El hash que publicó npm es ilegible.").into());
    }
    Ok(Expected::Sha512(bytes))
}

fn parse_github_digest(digest: &str) -> Result<Expected, String> {
    let hex = digest.strip_prefix("sha256:").ok_or(tr!(
        "GitHub published a hash that isn't sha256.",
        "O GitHub publicou um hash que não é sha256.",
        "GitHub publicó un hash que no es sha256."
    ))?;
    let bytes = decode_hex(hex).ok_or(tr!(
        "The hash GitHub published is unreadable.",
        "O hash publicado pelo GitHub está ilegível.",
        "El hash que publicó GitHub es ilegible."
    ))?;
    if bytes.len() != 32 {
        return Err(
            tr!("The hash GitHub published is unreadable.", "O hash publicado pelo GitHub está ilegível.", "El hash que publicó GitHub es ilegible.").into()
        );
    }
    Ok(Expected::Sha256(bytes))
}

fn decode_hex(hex: &str) -> Option<Vec<u8>> {
    if !hex.len().is_multiple_of(2) {
        return None;
    }
    (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok()).collect()
}

fn encode_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

// ---------- Instalar ----------

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "phase")]
pub enum InstallEvent {
    /// Procurando a versão mais nova.
    Resolving,
    Downloading {
        version: String,
        received: u64,
        total: Option<u64>,
    },
    /// Conferindo o arquivo com o hash do fabricante.
    Verifying,
    Extracting,
    /// Abrindo o programa uma vez, para ver se funciona.
    Checking,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallOutcome {
    version: String,
    path: String,
    /// `false`: já estava na versão mais nova.
    updated: bool,
}

#[derive(Default)]
struct InstallCtl {
    cancelled: AtomicBool,
    notify: Notify,
}

impl InstallCtl {
    fn check(&self) -> Result<(), String> {
        if self.cancelled.load(Ordering::SeqCst) { Err(CANCELLED.into()) } else { Ok(()) }
    }
}

const CANCELLED: &str = "cancelado";

#[derive(Default)]
pub struct Installs {
    running: Mutex<HashMap<AgentId, Arc<InstallCtl>>>,
}

#[tauri::command]
pub async fn agent_install(installs: State<'_, Installs>, id: AgentId, on_event: Channel<InstallEvent>) -> Result<InstallOutcome, String> {
    let ctl = Arc::new(InstallCtl::default());
    {
        let mut running = installs.running.lock().map_err(|_| tr!("internal state locked", "estado travado", "estado interno bloqueado"))?;
        if running.contains_key(&id) {
            return Err(tr!("I'm already setting up this program.", "Já estou preparando este programa.", "Ya estoy preparando este programa.").into());
        }
        running.insert(id, ctl.clone());
    }
    let result = install(id, &ctl, &|event| {
        let _ = on_event.send(event);
    })
    .await;
    if let Ok(mut running) = installs.running.lock() {
        running.remove(&id);
    }
    result
}

#[tauri::command]
pub async fn agent_install_cancel(installs: State<'_, Installs>, id: AgentId) -> Result<(), String> {
    if let Some(ctl) = installs.running.lock().ok().and_then(|m| m.get(&id).cloned()) {
        ctl.cancelled.store(true, Ordering::SeqCst);
        ctl.notify.notify_one();
    }
    Ok(())
}

/// Remove só a cópia que o OpenDoo instalou. Uma instalação feita pela pessoa nunca é tocada.
#[tauri::command]
pub async fn agent_uninstall(installs: State<'_, Installs>, id: AgentId) -> Result<(), String> {
    if installs.running.lock().map_err(|_| tr!("internal state locked", "estado travado", "estado interno bloqueado"))?.contains_key(&id) {
        return Err(tr!("Wait for the installation to finish.", "Espere a instalação terminar.", "Espera a que termine la instalación.").into());
    }
    let base = root()?.join(id.slug());
    if !tokio::fs::try_exists(&base).await.unwrap_or(false) {
        return Ok(());
    }
    // O manifesto sai primeiro: mesmo se algum arquivo estiver em uso, o OpenDoo para de usar esta cópia.
    let _ = tokio::fs::remove_file(base.join(MANIFEST)).await;
    tokio::task::spawn_blocking(move || std::fs::remove_dir_all(&base)).await.map_err(|e| e.to_string())?.map_err(|_| {
        tr!(
            "Couldn't delete all the files: close anything that is using the program and try again.",
            "Não consegui apagar todos os arquivos: feche o que estiver usando o programa e tente de novo.",
            "No pude borrar todos los archivos: cierra lo que esté usando el programa e inténtalo de nuevo."
        )
        .to_owned()
    })
}

async fn install(id: AgentId, ctl: &InstallCtl, emit: &impl Fn(InstallEvent)) -> Result<InstallOutcome, String> {
    let arch = Arch::current()?;
    let root = root()?.clone();
    emit(InstallEvent::Resolving);
    let client = client()?;
    let artifact = tokio::select! {
        r = resolve(&client, id, arch) => r?,
        _ = ctl.notify.notified() => return Err(CANCELLED.into()),
    };
    if let Some(current) = managed(id)
        && current.version == artifact.version
    {
        return Ok(InstallOutcome { version: current.version, path: current.exe.display().to_string(), updated: false });
    }

    if artifact.size.is_some_and(|s| s > MAX_DOWNLOAD) {
        return Err(too_big());
    }

    let base = root.join(id.slug());
    let staging = base.join(format!("{STAGING_PREFIX}{}", millis()));
    prepare(&base, &staging, &artifact).await?;
    let _cleanup = RemoveOnDrop(staging.clone());
    let package = staging.join("pacote");
    let digest = download(&client, &artifact, &package, ctl, emit).await?;

    emit(InstallEvent::Extracting);
    let files = staging.join("files");
    unpack(artifact.archive, &package, &files, ctl).await?;
    let _ = tokio::fs::remove_file(&package).await;
    ctl.check()?;

    // A pasta definitiva antes do teste: no Windows, renomear uma pasta logo depois de rodar algo dela pode falhar.
    let placed = place(&base, &files, &artifact).await?;
    let target_guard = RemoveOnDrop(placed.target.clone());
    let exe = placed.target.join(&placed.exe_rel);

    emit(InstallEvent::Checking);
    let check_path = placed.path_dirs.iter().map(|d| placed.target.join(d)).collect::<Vec<_>>();
    if agents::probe_version(&exe, id, &check_path).await.is_none() {
        return Err(tr!(
            "The downloaded program didn't open on this computer. If your antivirus warned about something, check it and try again.",
            "O programa baixado não abriu neste computador. Se o antivírus avisou algo, confira e tente de novo.",
            "El programa descargado no abrió en esta computadora. Si el antivirus avisó algo, revísalo e inténtalo de nuevo."
        )
        .into());
    }

    let manifest = Manifest {
        version: artifact.version.clone(),
        dir: placed.dir_name.clone(),
        executable: to_slash(&placed.exe_rel),
        path_dirs: placed.path_dirs.iter().map(|d| to_slash(d)).collect(),
        source: artifact.source.clone(),
        digest,
    };
    commit(&base, &manifest).await?;
    target_guard.disarm();
    remove_old_versions(base, placed.dir_name).await;
    Ok(InstallOutcome { version: artifact.version, path: exe.display().to_string(), updated: true })
}

/// Roda o trabalho de disco numa thread própria, fora das threads do Tokio.
async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tokio::task::spawn_blocking(work).await.map_err(|e| e.to_string())
}

fn too_big() -> String {
    let mb = MAX_DOWNLOAD / (1024 * 1024);
    tr!(
        format!("The download went over {mb} MB, much more than expected for this program, so I stopped. Try again later."),
        format!("O download passou de {mb} MB, bem mais que o esperado para este programa, então parei. Tente de novo mais tarde."),
        format!("La descarga pasó de {mb} MB, mucho más de lo esperado para este programa, así que me detuve. Inténtalo de nuevo más tarde.")
    )
}

/// A pasta do agente sem restos de instalações interrompidas, o espaço conferido e a pasta do download criada.
async fn prepare(base: &Path, staging: &Path, artifact: &Artifact) -> Result<(), String> {
    let (base, staging) = (base.to_owned(), staging.to_owned());
    let (size, unpacked) = (artifact.size, artifact.unpacked);
    blocking(move || {
        std::fs::create_dir_all(&base).map_err(|e| {
            tr!(
                format!("Couldn't create the program's folder: {e}"),
                format!("Não consegui criar a pasta do programa: {e}"),
                format!("No pude crear la carpeta del programa: {e}")
            )
        })?;
        remove_leftovers(&base);
        check_space(&base, size, unpacked)?;
        std::fs::create_dir_all(&staging).map_err(|e| {
            tr!(
                format!("Couldn't create the download folder: {e}"),
                format!("Não consegui criar a pasta do download: {e}"),
                format!("No pude crear la carpeta de la descarga: {e}")
            )
        })
    })
    .await?
}

/// Abre o pacote numa thread própria; o cancelamento interrompe no próximo arquivo.
async fn unpack(archive: Archive, package: &Path, files: &Path, ctl: &InstallCtl) -> Result<(), String> {
    let flag = Arc::new(AtomicBool::new(false));
    let extracting = {
        let (package, files, flag) = (package.to_owned(), files.to_owned(), flag.clone());
        tokio::task::spawn_blocking(move || extract(archive, &package, &files, &flag))
    };
    tokio::select! {
        r = extracting => r.map_err(|e| e.to_string())?,
        _ = ctl.notify.notified() => {
            flag.store(true, Ordering::SeqCst);
            Err(CANCELLED.into())
        }
    }
}

/// O programa já na pasta definitiva da versão.
struct Placed {
    dir_name: String,
    target: PathBuf,
    /// O executável, relativo a `target`.
    exe_rel: PathBuf,
    path_dirs: Vec<PathBuf>,
}

/// Acha o executável no pacote aberto e move tudo para `agents/<id>/<versão>`.
async fn place(base: &Path, files: &Path, artifact: &Artifact) -> Result<Placed, String> {
    let (base, files, version) = (base.to_owned(), files.to_owned(), artifact.version.clone());
    let (exe_names, path_names) = (artifact.exe_names, artifact.path_dirs);
    blocking(move || {
        let exe_rel = find_file(&files, exe_names).ok_or(tr!(
            "The downloaded package doesn't have the expected program. Use the install page.",
            "O pacote baixado não tem o programa esperado. Use a página de instalação.",
            "El paquete descargado no tiene el programa esperado. Usa la página de instalación."
        ))?;
        let path_dirs: Vec<PathBuf> = path_names.iter().filter_map(|name| find_dir(&files, name)).collect();
        let dir_name = free_name(&base, &version);
        let target = base.join(&dir_name);
        std::fs::rename(&files, &target).map_err(|e| {
            tr!(format!("Couldn't save the program: {e}"), format!("Não consegui guardar o programa: {e}"), format!("No pude guardar el programa: {e}"))
        })?;
        Ok(Placed { dir_name, target, exe_rel, path_dirs })
    })
    .await?
}

/// Grava o manifesto de uma vez (arquivo temporário e troca): a partir daqui o OpenDoo usa a versão nova.
async fn commit(base: &Path, manifest: &Manifest) -> Result<(), String> {
    let fail = |e: std::io::Error| {
        tr!(format!("Couldn't save the program: {e}"), format!("Não consegui guardar o programa: {e}"), format!("No pude guardar el programa: {e}"))
    };
    let tmp = base.join(format!("{MANIFEST}.tmp"));
    tokio::fs::write(&tmp, serde_json::to_vec_pretty(manifest).map_err(|e| e.to_string())?).await.map_err(fail)?;
    tokio::fs::rename(&tmp, base.join(MANIFEST)).await.map_err(fail)
}

/// Versões antigas: melhor esforço, uma delas pode estar rodando.
async fn remove_old_versions(base: PathBuf, keep: String) {
    let _ = blocking(move || {
        if let Ok(entries) = std::fs::read_dir(&base) {
            for entry in entries.flatten() {
                if entry.path().is_dir() && entry.file_name() != keep.as_str() {
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
    })
    .await;
}

/// Restos de uma instalação interrompida (app fechado no meio).
fn remove_leftovers(base: &Path) {
    if let Ok(entries) = std::fs::read_dir(base) {
        for entry in entries.flatten() {
            if entry.file_name().to_string_lossy().starts_with(STAGING_PREFIX) {
                let _ = std::fs::remove_dir_all(entry.path());
            }
        }
    }
}

fn check_space(base: &Path, size: Option<u64>, unpacked: Option<u64>) -> Result<(), String> {
    let download = size.or(unpacked.map(|u| u / 2)).unwrap_or(250 * 1024 * 1024);
    let unpacked = unpacked.unwrap_or(download.saturating_mul(3));
    let need = download.saturating_add(unpacked).saturating_add(SPACE_MARGIN);
    let Ok(disks) = sysinfo::Disks::new_with_refreshed_list() else { return Ok(()) };
    let free =
        (&disks).into_iter().filter(|d| base.starts_with(d.mount_point())).max_by_key(|d| d.mount_point().as_os_str().len()).map(|d| d.available_space());
    match free {
        Some(free) if free < need => {
            let mb = need / (1024 * 1024);
            Err(tr!(
                format!("Not enough disk space: the program needs about {mb} MB free."),
                format!("Falta espaço no disco: o programa precisa de uns {mb} MB livres."),
                format!("Falta espacio en el disco: el programa necesita unos {mb} MB libres.")
            ))
        }
        _ => Ok(()),
    }
}

/// Baixa, calculando o hash pelo caminho, e confere com o publicado. Devolve o hash, para o registro.
async fn download(client: &reqwest::Client, artifact: &Artifact, file: &Path, ctl: &InstallCtl, emit: &impl Fn(InstallEvent)) -> Result<String, String> {
    let resp = tokio::select! {
        r = client.get(&artifact.url).send() => r.map_err(network_error)?,
        _ = ctl.notify.notified() => return Err(CANCELLED.into()),
    };
    if !resp.status().is_success() {
        let code = resp.status().as_u16();
        return Err(tr!(
            format!("The download failed (the server answered {code}). Try again later."),
            format!("O download falhou (o servidor respondeu {code}). Tente de novo mais tarde."),
            format!("La descarga falló (el servidor respondió {code}). Inténtalo de nuevo más tarde.")
        ));
    }
    let total = resp.content_length().or(artifact.size);
    if total.is_some_and(|t| t > MAX_DOWNLOAD) {
        return Err(too_big());
    }
    let mut out = tokio::io::BufWriter::new(tokio::fs::File::create(file).await.map_err(|e| {
        tr!(format!("Couldn't save the download: {e}"), format!("Não consegui gravar o download: {e}"), format!("No pude guardar la descarga: {e}"))
    })?);
    let mut hasher = Hasher::new(artifact.expected.as_ref());
    let mut stream = resp.bytes_stream();
    let mut received = 0u64;
    let mut last = Instant::now();
    emit(InstallEvent::Downloading { version: artifact.version.clone(), received, total });
    loop {
        let chunk = tokio::select! {
            c = stream.next() => c,
            _ = ctl.notify.notified() => return Err(CANCELLED.into()),
        };
        match chunk {
            Some(Ok(bytes)) => {
                // Sem tamanho anunciado (ou com um falso), o teto vale pelo que de fato chega.
                if received + bytes.len() as u64 > MAX_DOWNLOAD {
                    return Err(too_big());
                }
                hasher.update(&bytes);
                out.write_all(&bytes).await.map_err(|e| write_error(&e))?;
                received += bytes.len() as u64;
                if last.elapsed() >= Duration::from_millis(150) {
                    last = Instant::now();
                    emit(InstallEvent::Downloading { version: artifact.version.clone(), received, total });
                }
            }
            Some(Err(e)) => return Err(network_error(e)),
            None => break,
        }
    }
    out.flush().await.map_err(|e| write_error(&e))?;
    emit(InstallEvent::Downloading { version: artifact.version.clone(), received, total });
    if total.is_some_and(|t| t != received) {
        return Err(tr!(
            "The download is incomplete. Try again.",
            "O download veio incompleto. Tente de novo.",
            "La descarga llegó incompleta. Inténtalo de nuevo."
        )
        .into());
    }

    emit(InstallEvent::Verifying);
    let (matches, digest) = hasher.finish(artifact.expected.as_ref());
    if !matches {
        return Err(tr!(
            "The downloaded file doesn't match what the maker published, so it wasn't installed. Try again later.",
            "O arquivo baixado não confere com o que o fabricante publicou, então não foi instalado. Tente de novo mais tarde.",
            "El archivo descargado no coincide con lo que publicó el fabricante, así que no se instaló. Inténtalo de nuevo más tarde."
        )
        .into());
    }
    Ok(digest)
}

fn write_error(e: &std::io::Error) -> String {
    if e.raw_os_error() == Some(112) {
        tr!("The disk filled up during the download.", "O disco encheu durante o download.", "El disco se llenó durante la descarga.").into()
    } else {
        tr!(format!("Couldn't save the download: {e}"), format!("Não consegui gravar o download: {e}"), format!("No pude guardar la descarga: {e}"))
    }
}

enum Hasher {
    Sha512(Sha512),
    Sha256(Sha256),
}

impl Hasher {
    /// Sem hash publicado, calcula o sha256 mesmo assim, para o registro.
    fn new(expected: Option<&Expected>) -> Self {
        match expected {
            Some(Expected::Sha512(_)) => Self::Sha512(Sha512::new()),
            _ => Self::Sha256(Sha256::new()),
        }
    }

    fn update(&mut self, bytes: &[u8]) {
        match self {
            Self::Sha512(h) => h.update(bytes),
            Self::Sha256(h) => h.update(bytes),
        }
    }

    fn finish(self, expected: Option<&Expected>) -> (bool, String) {
        match self {
            Self::Sha512(h) => {
                let got = h.finalize().to_vec();
                (matches!(expected, Some(Expected::Sha512(e)) if *e == got), format!("sha512-{}", base64::engine::general_purpose::STANDARD.encode(&got)))
            }
            Self::Sha256(h) => {
                let got = h.finalize().to_vec();
                let ok = match expected {
                    Some(Expected::Sha256(e)) => *e == got,
                    Some(Expected::Sha512(_)) => false,
                    None => true,
                };
                (ok, format!("sha256:{}", encode_hex(&got)))
            }
        }
    }
}

/// Abre o pacote em `dest`. Só cria arquivos e pastas comuns, sempre dentro de `dest`.
fn extract(archive: Archive, file: &Path, dest: &Path, cancelled: &AtomicBool) -> Result<(), String> {
    extract_up_to(archive, file, dest, cancelled, MAX_UNPACKED)
}

/// Grava um arquivo do pacote, somando ao total aberto; passou de `limit`, para.
fn write_limited(reader: impl std::io::Read, target: &Path, written: &mut u64, limit: u64) -> Result<(), String> {
    let mut out = File::create(target).map_err(|e| {
        tr!(
            format!("Couldn't open the downloaded package: {e}"),
            format!("Não consegui abrir o pacote baixado: {e}"),
            format!("No pude abrir el paquete descargado: {e}")
        )
    })?;
    let left = limit.saturating_sub(*written);
    let copied = std::io::copy(&mut reader.take(left.saturating_add(1)), &mut out).map_err(|e| {
        tr!(
            format!("Couldn't open the downloaded package: {e}"),
            format!("Não consegui abrir o pacote baixado: {e}"),
            format!("No pude abrir el paquete descargado: {e}")
        )
    })?;
    *written += copied;
    if *written > limit {
        let mb = limit / (1024 * 1024);
        return Err(tr!(
            format!("The downloaded package unpacks to more than {mb} MB, much more than expected, so I stopped."),
            format!("O pacote baixado abre em mais de {mb} MB, bem mais que o esperado, então parei."),
            format!("El paquete descargado se abre en más de {mb} MB, mucho más de lo esperado, así que me detuve.")
        ));
    }
    Ok(())
}

fn extract_up_to(archive: Archive, file: &Path, dest: &Path, cancelled: &AtomicBool, limit: u64) -> Result<(), String> {
    let fail = |e: &dyn std::fmt::Display| {
        tr!(
            format!("Couldn't open the downloaded package: {e}"),
            format!("Não consegui abrir o pacote baixado: {e}"),
            format!("No pude abrir el paquete descargado: {e}")
        )
    };
    std::fs::create_dir_all(dest).map_err(|e| fail(&e))?;
    let input = File::open(file).map_err(|e| fail(&e))?;
    let mut written = 0u64;
    match archive {
        Archive::NpmTgz => {
            let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(std::io::BufReader::new(input)));
            for entry in tar.entries().map_err(|e| fail(&e))? {
                if cancelled.load(Ordering::SeqCst) {
                    return Err(CANCELLED.into());
                }
                let mut entry = entry.map_err(|e| fail(&e))?;
                let path = entry.path().map_err(|e| fail(&e))?.into_owned();
                // Tudo vem dentro de `package/`.
                let Some(rel) = inside(&path, 1) else { continue };
                let target = dest.join(rel);
                match entry.header().entry_type() {
                    tar::EntryType::Directory => std::fs::create_dir_all(&target).map_err(|e| fail(&e))?,
                    tar::EntryType::Regular | tar::EntryType::Continuous => {
                        if let Some(parent) = target.parent() {
                            std::fs::create_dir_all(parent).map_err(|e| fail(&e))?;
                        }
                        write_limited(&mut entry, &target, &mut written, limit)?;
                    }
                    _ => {}
                }
            }
        }
        Archive::Zip => {
            let mut zip = zip::ZipArchive::new(std::io::BufReader::new(input)).map_err(|e| fail(&e))?;
            for i in 0..zip.len() {
                if cancelled.load(Ordering::SeqCst) {
                    return Err(CANCELLED.into());
                }
                let mut item = zip.by_index(i).map_err(|e| fail(&e))?;
                let Some(rel) = item.enclosed_name().and_then(|p| inside(&p, 0)) else { continue };
                let target = dest.join(rel);
                if item.is_dir() {
                    std::fs::create_dir_all(&target).map_err(|e| fail(&e))?;
                } else if item.is_file() {
                    if let Some(parent) = target.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| fail(&e))?;
                    }
                    write_limited(&mut item, &target, &mut written, limit)?;
                }
            }
        }
    }
    Ok(())
}

/// O caminho sem os `skip` primeiros componentes, se só tiver componentes comuns (nada de `..`, raiz ou unidade).
fn inside(path: &Path, skip: usize) -> Option<PathBuf> {
    let mut parts = Vec::new();
    for (i, component) in path.components().enumerate() {
        match component {
            Component::Normal(part) if i >= skip => parts.push(part),
            Component::Normal(_) | Component::CurDir => {}
            _ => return None,
        }
    }
    (!parts.is_empty()).then(|| parts.iter().collect())
}

/// O primeiro arquivo com um dos nomes, na ordem dos nomes; relativo a `dir`.
fn find_file(dir: &Path, names: &[&str]) -> Option<PathBuf> {
    let all = walk(dir);
    names.iter().find_map(|name| all.iter().find(|(p, is_dir)| !is_dir && p.file_name().is_some_and(|f| f.eq_ignore_ascii_case(name))).map(|(p, _)| p.clone()))
}

fn find_dir(dir: &Path, name: &str) -> Option<PathBuf> {
    walk(dir).into_iter().find(|(p, is_dir)| *is_dir && p.file_name().is_some_and(|f| f.eq_ignore_ascii_case(name))).map(|(p, _)| p)
}

/// Tudo dentro de `dir`, relativo a ele, mais raso primeiro.
fn walk(dir: &Path) -> Vec<(PathBuf, bool)> {
    let mut out = Vec::new();
    let mut queue = std::collections::VecDeque::from([(PathBuf::new(), 0usize)]);
    while let Some((rel, depth)) = queue.pop_front() {
        let Ok(entries) = std::fs::read_dir(dir.join(&rel)) else { continue };
        for entry in entries.flatten() {
            let child = rel.join(entry.file_name());
            let is_dir = entry.file_type().is_ok_and(|t| t.is_dir());
            if is_dir && depth < 8 {
                queue.push_back((child.clone(), depth + 1));
            }
            out.push((child, is_dir));
        }
    }
    out
}

fn free_name(base: &Path, version: &str) -> String {
    let taken = |name: &str| base.join(name).exists() && std::fs::remove_dir_all(base.join(name)).is_err();
    if !taken(version) { version.to_owned() } else { format!("{version}-{}", millis()) }
}

fn to_slash(path: &Path) -> String {
    path.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/")
}

fn millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or_default()
}

/// Apaga a pasta se a instalação não chegar ao fim.
struct RemoveOnDrop(PathBuf);

impl RemoveOnDrop {
    fn disarm(self) {
        std::mem::forget(self);
    }
}

impl Drop for RemoveOnDrop {
    /// Apagar centenas de arquivos leva tempo: dentro do Tokio vai para uma thread própria, sem esperar. Antes, a pasta
    /// troca de nome (rápido), para uma instalação logo em seguida não reaproveitar o nome dela enquanto ainda some; se
    /// o app fechar no meio, `remove_leftovers` termina o serviço.
    fn drop(&mut self) {
        let dir = std::mem::take(&mut self.0);
        let Ok(runtime) = tokio::runtime::Handle::try_current() else {
            let _ = std::fs::remove_dir_all(&dir);
            return;
        };
        let trash = dir.with_file_name(format!("{STAGING_PREFIX}lixo-{}", millis()));
        let doomed = if std::fs::rename(&dir, &trash).is_ok() { trash } else { dir };
        drop(runtime.spawn_blocking(move || std::fs::remove_dir_all(doomed)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn digests() {
        let good = base64::engine::general_purpose::STANDARD.encode([7u8; 64]);
        assert_eq!(parse_integrity(&format!("sha1-abc sha512-{good}")), Ok(Expected::Sha512(vec![7; 64])));
        assert!(parse_integrity("sha1-abc").is_err());
        assert!(parse_integrity("sha512-curto").is_err());
        let hex = "320724849138e08ab7dbb4686f2c1a21eb0fe9607658eb668851e16e16c428b2";
        assert_eq!(parse_github_digest(&format!("sha256:{hex}")), Ok(Expected::Sha256(decode_hex(hex).unwrap())));
        assert!(parse_github_digest("md5:00").is_err());
        assert!(parse_github_digest("sha256:zz").is_err());
        assert_eq!(encode_hex(&decode_hex(hex).unwrap()), hex);
    }

    #[test]
    fn hasher_checks() {
        let data = b"opendoo";
        let sha256 = Sha256::digest(data).to_vec();
        let sha512 = Sha512::digest(data).to_vec();
        for (expected, ok) in [
            (Some(Expected::Sha256(sha256.clone())), true),
            (Some(Expected::Sha256(vec![0; 32])), false),
            (Some(Expected::Sha512(sha512)), true),
            (Some(Expected::Sha512(vec![0; 64])), false),
            (None, true),
        ] {
            let mut h = Hasher::new(expected.as_ref());
            h.update(&data[..3]);
            h.update(&data[3..]);
            assert_eq!(h.finish(expected.as_ref()).0, ok, "{expected:?}");
        }
    }

    #[test]
    fn hosts_and_versions() {
        assert!(require_host("https://registry.npmjs.org/x/-/x-1.0.0.tgz", &["registry.npmjs.org"]).is_ok());
        assert!(require_host("http://registry.npmjs.org/x.tgz", &["registry.npmjs.org"]).is_err());
        assert!(require_host("https://registry.npmjs.org.evil.com/x.tgz", &["registry.npmjs.org"]).is_err());
        assert!(require_host("https://downloads.cursor.com/lab/a.zip", &["downloads.cursor.com"]).is_ok());
        assert!(valid_version("2.1.336") && valid_version("2026.12.02-5c6ebdc") && valid_version("1.0.0+build"));
        assert!(!valid_version("../x") && !valid_version("1/2") && !valid_version("") && !valid_version(".hidden"));
    }

    #[test]
    fn paths_stay_inside() {
        assert_eq!(inside(Path::new("package/bin/opencode.exe"), 1), Some(PathBuf::from("bin/opencode.exe")));
        assert_eq!(inside(Path::new("package"), 1), None);
        assert_eq!(inside(Path::new("package/../x"), 1), None);
        assert_eq!(inside(Path::new("/etc/passwd"), 0), None);
        assert_eq!(inside(Path::new("./dist-package/cursor-agent.cmd"), 0), Some(PathBuf::from("dist-package/cursor-agent.cmd")));
        assert!(is_relative_inside("2.1.0/claude.exe") && !is_relative_inside("../x") && !is_relative_inside(r"C:\x") && !is_relative_inside(""));
    }

    #[test]
    fn extracts_npm_and_zip() {
        let dir = std::env::temp_dir().join(format!("opendoo-extract-{}", millis()));
        let _cleanup = RemoveOnDrop(dir.clone());
        std::fs::create_dir_all(&dir).unwrap();

        let tgz = dir.join("p.tgz");
        {
            let gz = flate2::write::GzEncoder::new(File::create(&tgz).unwrap(), flate2::Compression::fast());
            let mut builder = tar::Builder::new(gz);
            for (name, body) in [("package/bin/tool.exe", &b"exe"[..]), ("package/codex-path/rg.exe", b"rg")] {
                let mut header = tar::Header::new_gnu();
                header.set_size(body.len() as u64);
                header.set_mode(0o755);
                header.set_cksum();
                builder.append_data(&mut header, name, body).unwrap();
            }
            builder.into_inner().unwrap().finish().unwrap();
        }
        let out = dir.join("npm");
        extract(Archive::NpmTgz, &tgz, &out, &AtomicBool::new(false)).unwrap();
        assert_eq!(find_file(&out, &["missing.exe", "TOOL.exe"]), Some(PathBuf::from("bin").join("tool.exe")));
        assert_eq!(find_dir(&out, "codex-path"), Some(PathBuf::from("codex-path")));

        let zip_path = dir.join("p.zip");
        {
            let mut writer = zip::ZipWriter::new(File::create(&zip_path).unwrap());
            let options = zip::write::SimpleFileOptions::default();
            writer.start_file("dist-package/cursor-agent.cmd", options).unwrap();
            std::io::Write::write_all(&mut writer, b"@echo off").unwrap();
            writer.start_file("../escape.txt", options).unwrap();
            std::io::Write::write_all(&mut writer, b"no").unwrap();
            writer.finish().unwrap();
        }
        let out = dir.join("zip");
        extract(Archive::Zip, &zip_path, &out, &AtomicBool::new(false)).unwrap();
        assert_eq!(find_file(&out, &["cursor-agent.cmd"]), Some(PathBuf::from("dist-package").join("cursor-agent.cmd")));
        assert!(!dir.join("escape.txt").exists());
        assert!(extract(Archive::Zip, &zip_path, &dir.join("c"), &AtomicBool::new(true)).is_err());
        // Um pacote que abre em mais que o teto para no meio.
        let err = extract_up_to(Archive::NpmTgz, &tgz, &dir.join("grande"), &AtomicBool::new(false), 4).unwrap_err();
        assert!(err.contains("more than"), "{err}");
    }

    #[test]
    fn redirects_stay_with_the_maker() {
        for ok in ["registry.npmjs.org", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "downloads.cursor.com"] {
            assert!(allowed_host(ok), "{ok}");
        }
        for bad in ["evil.com", "downloads.cursor.com.evil.com", "githubusercontent.com.evil.com", "npmjs.org"] {
            assert!(!allowed_host(bad), "{bad}");
        }
    }

    /// Instala de verdade numa pasta temporária, baixando do fabricante. `OPENDOO_INSTALL=claude-code,codex`
    /// escolhe quais (padrão: opencode). `cargo test --lib agent_install::tests::real_install -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_install() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let dir = std::env::temp_dir().join(format!("opendoo-install-{}", millis()));
        let _ = ROOT.set(dir.clone());
        let _cleanup = RemoveOnDrop(dir.clone());
        let wanted = std::env::var("OPENDOO_INSTALL").unwrap_or_else(|_| "opencode".into());
        for slug in wanted.split(',') {
            let id: AgentId = serde_json::from_value(Value::String(slug.trim().into())).expect("agente");
            let ctl = InstallCtl::default();
            let started = Instant::now();
            let last = Mutex::new(String::new());
            let outcome = install(id, &ctl, &|e| {
                let line = match &e {
                    InstallEvent::Downloading { received, total, .. } => format!("download {}/{:?} MB", received / 1_048_576, total.map(|t| t / 1_048_576)),
                    other => serde_json::to_string(other).unwrap(),
                };
                let mut last = last.lock().unwrap();
                if !line.starts_with("download") || started.elapsed().as_secs().is_multiple_of(5) && *last != line {
                    println!("  {slug}: {line}");
                }
                *last = line;
            })
            .await;
            let outcome = outcome.unwrap_or_else(|e| panic!("{slug}: {e}"));
            println!("{slug}: {} em {:?} -> {}", outcome.version, started.elapsed(), outcome.path);
            let m = managed(id).expect("manifesto");
            assert_eq!(m.version, outcome.version);
            assert!(agents::probe_version(&m.exe, id, &m.path_dirs).await.is_some());
            let again = install(id, &InstallCtl::default(), &|_| {}).await.unwrap();
            assert!(!again.updated, "a mesma versão não baixa de novo");
        }
    }
}
