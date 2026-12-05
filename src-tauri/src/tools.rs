//! Ferramentas nativas: as que o agente local chama direto (`run`, só as de leitura) e as que o OpenDoo serve como
//! MCP embutido (`opendoo --mcp <grupo>`, ver opendoo_mcp.rs), que também mudam coisas: mandar para a Lixeira, copiar,
//! limpar a fila da impressora, criar um lembrete. Quem decide se uma mudança pode rodar é quem chama o MCP (a
//! confirmação do OpenDoo ou a do agente); aqui ficam só as travas que valem sempre, como nunca apagar de vez.

mod calendar;
mod docs;
mod files;
mod link;
mod net;
mod paths;
mod printers;
mod totals;

use std::{
    collections::HashMap,
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use paths::{is_cloud_only, is_link, is_network, private_below, reaches_network, walk_tree};
use serde_json::{Value, json};
use sysinfo::{Disks, Networks, ProcessesToUpdate, System};

const GB: f64 = 1024.0 * 1024.0 * 1024.0;
const MB: f64 = 1024.0 * 1024.0;

fn gb(bytes: u64) -> f64 {
    (bytes as f64 / GB * 10.0).round() / 10.0
}

fn mb(bytes: u64) -> f64 {
    (bytes as f64 / MB * 10.0).round() / 10.0
}

pub(crate) fn home() -> PathBuf {
    dirs::home_dir().or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from)).unwrap_or_default()
}

/// As pastas pessoais como o Windows as vê: com o backup do OneDrive ligado, Documentos e Área de Trabalho ficam
/// dentro da pasta do OneDrive, e `home\Documents` fica vazia.
fn user_folder(name: &str) -> PathBuf {
    let known = match name {
        "Downloads" => dirs::download_dir(),
        "Desktop" => dirs::desktop_dir(),
        "Documents" => dirs::document_dir(),
        "Pictures" => dirs::picture_dir(),
        "Videos" => dirs::video_dir(),
        "Music" => dirs::audio_dir(),
        _ => None,
    };
    known.unwrap_or_else(|| home().join(name))
}

/// Um caminho vindo do modelo: aceita `~` no começo, como os caminhos que as ferramentas mostram.
fn user_path(raw: &str) -> PathBuf {
    let raw = raw.trim().trim_matches('"');
    if raw == "~" {
        return home();
    }
    match raw.strip_prefix("~\\").or_else(|| raw.strip_prefix("~/")) {
        Some(rest) => home().join(rest),
        None => PathBuf::from(raw),
    }
}

/// `canonicalize` sem o `\\?\` que o Windows põe na frente, para comparar e mostrar como a pessoa escreve.
fn canonical(path: &Path) -> std::io::Result<PathBuf> {
    let full = std::fs::canonicalize(path)?;
    let text = full.to_string_lossy();
    Ok(match text.strip_prefix(r"\\?\") {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        Some(rest) if rest.starts_with("UNC\\") => PathBuf::from(format!(r"\\{}", &rest[4..])),
        _ => full,
    })
}

/// `path` é `dir` ou está dentro dela. Sem diferença de maiúsculas, como no Windows.
fn is_within(path: &Path, dir: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().replace('/', "\\").to_lowercase().trim_end_matches('\\').to_owned();
    let (p, d) = (norm(path), norm(dir));
    !d.is_empty() && (p == d || p.strip_prefix(&d).is_some_and(|rest| rest.starts_with('\\')))
}

/// Pastas do sistema, onde nenhuma ferramenta lê documentos nem grava.
fn system_dirs() -> Vec<PathBuf> {
    ["SystemRoot", "windir", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData"]
        .iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
        .map(|p| canonical(&p).unwrap_or(p))
        .collect()
}

/// Onde moram as configurações e senhas salvas dos programas (AppData, `.ssh`, `.aws`, pastas ocultas): fora do
/// alcance das ferramentas, mesmo estando dentro da pasta do usuário. `path` já está dentro de `home`.
fn is_private_config(path: &Path, home: &Path) -> bool {
    private_below(path, home)
}

fn network_refused() -> String {
    tr!(
        "For safety, I don't open network paths (\\\\server\\...) or shortcuts that lead to them: opening one hands your Windows identity to whoever controls the server.",
        "Por segurança, não abro caminhos de rede (\\\\servidor\\...) nem atalhos que levam a eles: abrir um deles entrega a identidade do Windows a quem controla o servidor.",
        "Por seguridad, no abro rutas de red (\\\\servidor\\...) ni accesos directos que lleven a ellas: abrir una entrega la identidad de Windows a quien controla el servidor."
    )
    .to_owned()
}

/// Um caminho que veio do modelo, conferido antes de abrir qualquer coisa: absoluto e sem passar pela rede, nem
/// por um link que leve a ela. Devolve o caminho de verdade (`canonicalize` abre o arquivo, por isso vem depois).
fn local_real(raw: &str) -> Result<PathBuf, String> {
    let path = user_path(raw);
    if !path.is_absolute() {
        return Err(tr!(
            format!("I need the full path (like C:\\Users\\... or ~\\Documents\\...), not \"{raw}\"."),
            format!("Preciso do caminho completo (como C:\\Users\\... ou ~\\Documents\\...), não \"{raw}\"."),
            format!("Necesito la ruta completa (como C:\\Users\\... o ~\\Documents\\...), no \"{raw}\".")
        ));
    }
    if is_network(&path) || reaches_network(&path) {
        return Err(network_refused());
    }
    let real = canonical(&path).map_err(|_| {
        let shown = tidy(&path);
        tr!(format!("I couldn't find {shown}."), format!("Não achei {shown}."), format!("No encontré {shown}."))
    })?;
    // Uma unidade mapeada (Z: → \\servidor) só aparece como rede depois de resolvida.
    if is_network(&real) {
        return Err(network_refused());
    }
    Ok(real)
}

/// Por que um lugar fica fora do alcance das ferramentas, ou `None` se pode: a pasta do usuário (fora de AppData e
/// das pastas ocultas) e os outros discos (D:, pen drive), também fora das pastas ocultas e privadas deles.
fn forbidden_place(real: &Path) -> Option<String> {
    if system_dirs().iter().any(|d| is_within(real, d)) {
        let shown = tidy(real);
        return Some(tr!(format!("system folders ({shown})"), format!("pastas do sistema ({shown})"), format!("carpetas del sistema ({shown})")));
    }
    let home = canonical(&home()).unwrap_or_else(|_| home());
    if is_within(real, &home) {
        return is_private_config(real, &home).then(|| {
            tr!(
                "AppData or hidden folders: that's where programs keep passwords and settings",
                "AppData nem pastas ocultas: lá ficam senhas e configurações dos programas",
                "AppData ni carpetas ocultas: ahí se guardan contraseñas y configuraciones de los programas"
            )
            .to_owned()
        });
    }
    let system_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into()).to_lowercase();
    if real.to_string_lossy().to_lowercase().starts_with(&system_drive) {
        let shown = tidy(real);
        return Some(tr!(
            format!("{shown} (on the system disk, only your user folder)"),
            format!("{shown} (no disco do sistema, só a sua pasta de usuário)"),
            format!("{shown} (en el disco del sistema, solo tu carpeta de usuario)")
        ));
    }
    let text = real.to_string_lossy();
    let root = text.find('\\').map(|i| &text[..=i]).unwrap_or(&text);
    private_below(real, Path::new(root)).then(|| {
        tr!(
            "hidden or system folders on this disk (like $RECYCLE.BIN and .ssh)",
            "pastas ocultas ou do sistema deste disco (como $RECYCLE.BIN e .ssh)",
            "carpetas ocultas o del sistema de este disco (como $RECYCLE.BIN y .ssh)"
        )
        .to_owned()
    })
}

/// O caminho de verdade de um arquivo ou pasta que uma ferramenta vai ler (ver `local_real` e `forbidden_place`).
/// Um atalho (.lnk, .url) que leva à rede também é recusado, conferido pelos bytes do atalho, sem abrir o alvo.
fn readable(raw: &str) -> Result<PathBuf, String> {
    let real = local_real(raw)?;
    if let Some(why) = forbidden_place(&real) {
        return Err(tr!(format!("For safety, I don't read {why}."), format!("Por segurança, não leio {why}."), format!("Por seguridad, no leo {why}.")));
    }
    let ext = real.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if matches!(ext.as_str(), "lnk" | "url") && real.is_file() {
        let mut bytes = vec![];
        let read = std::fs::File::open(&real).and_then(|f| std::io::Read::read_to_end(&mut std::io::Read::take(f, 1024 * 1024), &mut bytes));
        if read.is_err() || paths::shortcut_reaches_network(&bytes) {
            return Err(network_refused());
        }
    }
    Ok(real)
}

/// Dias desde 1970-01-01 para (ano, mês, dia), no calendário gregoriano (algoritmo de Howard Hinnant).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// O inverso de `civil_from_days`.
fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = if m > 2 { m - 3 } else { m + 9 } as i64;
    let doy = (153 * mp + 2) / 5 + d as i64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// A data (UTC) no formato AAAA-MM-DD.
fn ymd(time: SystemTime) -> String {
    let secs = time.duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    format!("{y:04}-{m:02}-{d:02}")
}

/// Um texto cortado em `max` caracteres (nunca no meio de um).
fn clip_chars(text: &mut String, max: usize) -> bool {
    match text.char_indices().nth(max) {
        Some((cut, _)) => {
            text.truncate(cut);
            true
        }
        None => false,
    }
}

/// Troca o começo da pasta do usuário por `~`, para o modelo não precisar ver o nome da conta.
fn tidy(path: &Path) -> String {
    tidy_str(&path.display().to_string())
}

fn tidy_str(text: &str) -> String {
    match std::env::var("USERPROFILE") {
        // `get` e não `[..]`: o começo pode não ser um limite de caractere (nome com acento em outra caixa).
        Ok(home) if !home.is_empty() && text.get(..home.len()).is_some_and(|start| start.to_lowercase() == home.to_lowercase()) => {
            format!("~{}", &text[home.len()..])
        }
        _ => text.to_owned(),
    }
}

/// A versão do driver como o fabricante divulga. A NVIDIA chama de "560.94" o que o Windows guarda como
/// "32.0.15.6094" (os últimos cinco dígitos); as outras usam a versão do Windows mesmo.
fn driver_version(gpu: &str, windows: &str) -> String {
    let digits: String = windows.split('.').skip(2).collect();
    if gpu.to_lowercase().contains("nvidia") && digits.len() >= 5 && digits.chars().all(|c| c.is_ascii_digit()) {
        let last = &digits[digits.len() - 5..];
        return format!("{}.{}", &last[..3], &last[3..]);
    }
    windows.to_owned()
}

pub fn pc_overview() -> Result<Value, String> {
    let mut sys = System::new().map_err(|e| e.to_string())?;
    sys.refresh_memory();
    sys.refresh_cpu_all();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let mut by_name: HashMap<String, (u64, usize)> = HashMap::new();
    for p in sys.processes().values() {
        let name = p.name().to_string_lossy().trim_end_matches(".exe").to_owned();
        let entry = by_name.entry(name).or_default();
        entry.0 += p.memory();
        entry.1 += 1;
    }
    let mut top: Vec<_> = by_name.into_iter().collect();
    top.sort_by_key(|p| std::cmp::Reverse(p.1.0));
    let top: Vec<Value> =
        top.into_iter().take(6).map(|(name, (mem, n))| json!({ "programa": name, "memoria_mb": mem / (1024 * 1024), "processos": n })).collect();

    let disk_list = Disks::new_with_refreshed_list().map_err(|e| e.to_string())?;
    let disks: Vec<Value> = disk_list
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| {
            let free_pct = (d.available_space() as f64 / d.total_space() as f64 * 100.0).round();
            json!({
                "unidade": d.mount_point().display().to_string(),
                "nome": d.name().to_string_lossy(),
                "tipo": d.kind().to_string(),
                "total_gb": gb(d.total_space()),
                "livre_gb": gb(d.available_space()),
                "livre_pct": free_pct,
            })
        })
        .collect();

    let total = sys.total_memory();
    let used = total.saturating_sub(sys.available_memory());
    let video: Vec<Value> = crate::hardware::gpus()
        .into_iter()
        .map(|g| {
            json!({
                "nome": g.name,
                "memoria_de_video_gb": gb(g.vram_bytes),
                "memoria_compartilhada_gb": gb(g.shared_bytes),
                // Abaixo de 1 GB próprio, a placa quase sempre é integrada ao processador e usa a memória do sistema.
                "integrada": g.vram_bytes < 1024 * 1024 * 1024,
                "versao_do_driver": g.driver_version.as_deref().map(|v| driver_version(&g.name, v)),
            })
        })
        .collect();
    Ok(json!({
        "sistema": System::long_os_version().ok(),
        "processador": sys.cpus().first().map(|c| c.brand().trim().to_owned()),
        "nucleos_logicos": sys.cpus().len(),
        "memoria_total_gb": gb(total),
        "memoria_em_uso_gb": gb(used),
        "memoria_em_uso_pct": if total > 0 { (used as f64 / total as f64 * 100.0).round() } else { 0.0 },
        "ligado_ha_horas": System::uptime().unwrap_or(0) / 3600,
        "placas_de_video": video,
        "discos": disks,
        "programas_que_mais_usam_memoria": top,
    }))
}

#[cfg(windows)]
pub fn pc_startup() -> Value {
    use winreg::{RegKey, enums::*};

    let run = r"Software\Microsoft\Windows\CurrentVersion\Run";
    let (this_user, all_users) = (tr!("this user only", "só este usuário", "solo este usuario"), tr!("all users", "todos os usuários", "todos los usuarios"));
    let sources = [
        (HKEY_CURRENT_USER, run, this_user, r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"),
        (HKEY_LOCAL_MACHINE, run, all_users, r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"),
        (
            HKEY_LOCAL_MACHINE,
            r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
            all_users,
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run32",
        ),
    ];
    let mut items = vec![];
    for (hive, path, scope, approved_path) in sources {
        let root = RegKey::predef(hive);
        let Ok(key) = root.open_subkey_with_flags(path, KEY_READ) else { continue };
        let approved = root.open_subkey_with_flags(approved_path, KEY_READ).ok();
        for (name, value) in key.enum_values().flatten() {
            // Em StartupApproved, o primeiro byte par (2, 6) é ativo e o ímpar (3, 7) é desativado.
            let enabled =
                approved.as_ref().and_then(|a| a.get_raw_value(&name).ok()).and_then(|v| v.bytes.first().copied()).map(|b| b % 2 == 0).unwrap_or(true);
            let mut command = tidy_str(&value.to_string().replace('"', ""));
            // Em caracteres, não em bytes: `truncate` no meio de um "ã" derrubaria a ferramenta.
            if let Some((cut, _)) = command.char_indices().nth(160) {
                command.truncate(cut);
            }
            items.push(json!({ "programa": name, "comando": command, "para": scope, "ativo": enabled }));
        }
    }
    let mut folders = vec![];
    if let Ok(appdata) = std::env::var("APPDATA") {
        folders.push(PathBuf::from(appdata).join(r"Microsoft\Windows\Start Menu\Programs\Startup"));
    }
    if let Ok(data) = std::env::var("ProgramData") {
        folders.push(PathBuf::from(data).join(r"Microsoft\Windows\Start Menu\Programs\StartUp"));
    }
    for folder in folders {
        let Ok(entries) = std::fs::read_dir(&folder) else { continue };
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            items.push(json!({ "programa": name.trim_end_matches(".lnk"), "comando": tidy(&entry.path()), "para": tr!("Startup folder", "pasta Inicializar", "carpeta Inicio"), "ativo": true }));
        }
    }
    let active = items.iter().filter(|i| i["ativo"] == json!(true)).count();
    json!({ "total": items.len(), "ativos": active, "programas": items })
}

#[cfg(not(windows))]
pub fn pc_startup() -> Value {
    json!({ "erro": tr!("Only available on Windows in this version.", "Disponível só no Windows nesta versão.", "Disponible solo en Windows en esta versión.") })
}

/// Um programa do Windows pelo caminho completo (%SystemRoot%), e não pelo PATH: o Windows pode estar em outro
/// disco, e um homônimo na pasta atual ou no PATH não deve rodar no lugar.
#[cfg(windows)]
fn windows_exe(relative: &str) -> PathBuf {
    std::env::var_os("SystemRoot").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Windows")).join(relative)
}

#[cfg(windows)]
fn system32(exe: &str) -> PathBuf {
    windows_exe(&format!(r"System32\{exe}"))
}

#[cfg(windows)]
fn wevtutil(log: &str, query: &str, max: u32) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new(system32("wevtutil.exe"))
        .args(["qe", log, &format!("/q:{query}"), &format!("/c:{max}"), "/rd:true", "/f:xml"])
        .creation_flags(crate::process::NO_WINDOW)
        .output()
        .map_err(|e| {
            tr!(
                format!("I couldn't read the event log: {e}"),
                format!("Não consegui ler o log de eventos: {e}"),
                format!("No pude leer el registro de eventos: {e}")
            )
        })?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_owned());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Divide a saída XML do wevtutil em eventos e devolve (id, data, primeiro campo de dados).
pub fn parse_events(xml: &str) -> Vec<(u32, String, Option<String>)> {
    xml.split("<Event ")
        .skip(1)
        .filter_map(|ev| {
            let id_start = ev.find("<EventID")?;
            let rest = &ev[id_start..];
            let gt = rest.find('>')?;
            let lt = rest[gt..].find('<')?;
            let id: u32 = rest[gt + 1..gt + lt].trim().parse().ok()?;
            let when = ev.find("SystemTime='").map(|p| &ev[p + 12..]).and_then(|r| r.find('\'').map(|e| r[..e.min(10)].to_owned())).unwrap_or_default();
            let data = ev.find("<Data").and_then(|p| {
                let r = &ev[p..];
                let gt = r.find('>')?;
                if r[..gt].ends_with('/') {
                    return None;
                }
                let end = r[gt..].find('<')?;
                Some(r[gt + 1..gt + end].trim().to_owned()).filter(|s| !s.is_empty())
            });
            Some((id, when, data))
        })
        .collect()
}

#[cfg(windows)]
pub fn pc_stability() -> Result<Value, String> {
    // 90 dias em milissegundos. 41 (Kernel-Power): o PC voltou sem ter desligado direito (travou, faltou energia,
    // botão segurado). 6008 (EventLog): o aviso que o Windows grava ao ligar de novo depois disso, quase sempre em
    // par com o 41. 1001: tela azul. 1074 (User32): desligamento ou reinício pedido pela pessoa ou por um programa.
    let system = wevtutil(
        "System",
        "*[System[(EventID=41 or EventID=6008 or EventID=1001 or EventID=1074) and TimeCreated[timediff(@SystemTime) <= 7776000000]]]",
        400,
    )?;
    let events = parse_events(&system);
    let count = |id: u32| events.iter().filter(|e| e.0 == id).count();
    let dates = |id: u32| events.iter().filter(|e| e.0 == id).take(5).map(|e| e.1.clone()).collect::<Vec<_>>();

    // Programas que fecharam com erro nos últimos 30 dias.
    let apps =
        wevtutil("Application", "*[System[Provider[@Name='Application Error'] and (EventID=1000) and TimeCreated[timediff(@SystemTime) <= 2592000000]]]", 300)
            .unwrap_or_default();
    let mut crashes: HashMap<String, usize> = HashMap::new();
    for (_, _, name) in parse_events(&apps) {
        if let Some(name) = name {
            *crashes.entry(name).or_default() += 1;
        }
    }
    let mut crashes: Vec<_> = crashes.into_iter().collect();
    crashes.sort_by_key(|c| std::cmp::Reverse(c.1));

    Ok(json!({
        "periodo": tr!("last 90 days", "últimos 90 dias", "últimos 90 días"),
        "telas_azuis": count(1001),
        "datas_telas_azuis": dates(1001),
        "desligamentos_inesperados": count(41),
        "datas_desligamentos_inesperados": dates(41),
        "avisos_de_desligamento_anterior_inesperado": count(6008),
        "desligamentos_ou_reinicios_pedidos": count(1074),
        "explicacao": tr!(
            "desligamentos_inesperados: the PC came back without having shut down properly (it froze, the power went out or the button was held down). avisos_de_desligamento_anterior_inesperado: the record Windows makes when it starts after that, usually paired with the previous one (don't add the two). desligamentos_ou_reinicios_pedidos: requested by the person or by a program, like Windows Update; these are normal.",
            "desligamentos_inesperados: o PC voltou sem ter desligado direito (travou, faltou energia ou o botão foi segurado). avisos_de_desligamento_anterior_inesperado: o registro que o Windows faz ao ligar depois disso, normalmente em par com o anterior (não some os dois). desligamentos_ou_reinicios_pedidos: pedidos pela pessoa ou por um programa, como o Windows Update; são normais.",
            "desligamentos_inesperados: la PC volvió sin haberse apagado bien (se colgó, se fue la luz o se mantuvo presionado el botón). avisos_de_desligamento_anterior_inesperado: el registro que hace Windows al encenderse después de eso, normalmente en par con el anterior (no sumes los dos). desligamentos_ou_reinicios_pedidos: pedidos por la persona o por un programa, como Windows Update; son normales."
        ),
        "programas_que_mais_fecharam_com_erro_30_dias": crashes.into_iter().take(5).map(|(p, n)| json!({ "programa": p, "vezes": n })).collect::<Vec<_>>(),
    }))
}

#[cfg(not(windows))]
pub fn pc_stability() -> Result<Value, String> {
    Ok(
        json!({ "erro": tr!("Only available on Windows in this version.", "Disponível só no Windows nesta versão.", "Disponible solo en Windows en esta versión.") }),
    )
}

/// Quantos instaladores antigos o files_scan mostra, pelo caminho, dos maiores para os menores.
const SHOWN_INSTALLERS: usize = 25;

type FoundFile = (u64, PathBuf, Option<SystemTime>);

struct Walk {
    bytes: u64,
    files: u64,
    /// Arquivos que estão só na nuvem (OneDrive): aparecem com tamanho, mas não ocupam o disco.
    cloud_bytes: u64,
    partial: bool,
    largest: Vec<FoundFile>,
    old_installers: Vec<FoundFile>,
}

fn walk(root: &Path, budget: Duration, installers: bool) -> Walk {
    let mut w = Walk { bytes: 0, files: 0, cloud_bytes: 0, partial: false, largest: vec![], old_installers: vec![] };
    let old = SystemTime::now() - Duration::from_secs(90 * 86_400);
    let end = walk_tree(&[root.to_path_buf()], Some(Instant::now() + budget), |e| {
        if e.meta.is_dir() {
            return true;
        }
        let size = e.meta.len();
        if is_cloud_only(&e.meta) {
            w.cloud_bytes += size;
            return true;
        }
        w.bytes += size;
        w.files += 1;
        let modified = e.meta.modified().ok();
        if size > 50 * 1024 * 1024 {
            w.largest.push((size, e.path.clone(), modified));
        }
        if installers && modified.is_some_and(|m| m < old) {
            let ext = e.path.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
            if matches!(ext.as_str(), "exe" | "msi" | "zip" | "rar" | "7z" | "iso") {
                w.old_installers.push((size, e.path.clone(), modified));
            }
        }
        true
    });
    w.partial = end.partial;
    w
}

pub fn files_scan() -> Value {
    let mut folders: Vec<(&str, PathBuf)> =
        ["Downloads", "Desktop", "Documents", "Pictures", "Videos", "Music"].into_iter().map(|n| (n, user_folder(n))).collect();
    if let Ok(temp) = std::env::var("TEMP") {
        folders.push((tr!("Temporary files (TEMP)", "Temporários (TEMP)", "Temporales (TEMP)"), PathBuf::from(temp)));
    }
    let mut out = vec![];
    let mut largest = vec![];
    let mut installers = vec![];
    for (name, path) in folders {
        if !path.exists() {
            continue;
        }
        let w = walk(&path, Duration::from_secs(4), name == "Downloads");
        if name == "Downloads" {
            installers = w.old_installers;
        }
        largest.extend(w.largest);
        out.push(json!({
            "pasta": name,
            "caminho": tidy(&path),
            "tamanho_gb": gb(w.bytes),
            "arquivos": w.files,
            "so_na_nuvem_gb": gb(w.cloud_bytes),
            "contagem_parcial": w.partial,
        }));
    }
    largest.sort_by_key(|f| std::cmp::Reverse(f.0));
    let now = SystemTime::now();
    let largest: Vec<Value> = largest
        .into_iter()
        .take(8)
        .map(|(size, path, modified)| {
            let days = modified.and_then(|m| now.duration_since(m).ok()).map(|d| d.as_secs() / 86_400);
            json!({ "arquivo": tidy(&path), "tamanho_gb": gb(size), "dias_sem_mudar": days })
        })
        .collect();
    installers.sort_by_key(|f| std::cmp::Reverse(f.0));
    let installer_bytes: u64 = installers.iter().map(|f| f.0).sum();
    let shown: Vec<Value> = installers
        .iter()
        .take(SHOWN_INSTALLERS)
        .map(|(size, path, modified)| json!({ "caminho": tidy(path), "tamanho_mb": mb(*size), "modificado": modified.map(ymd) }))
        .collect();
    json!({
        "pastas": out,
        "maiores_arquivos": largest,
        "instaladores_antigos_em_downloads": {
            "quantidade": installers.len(),
            "tamanho_gb": gb(installer_bytes),
            "criterio": tr!("exe, msi, zip, rar, 7z and iso older than 90 days", "exe, msi, zip, rar, 7z e iso com mais de 90 dias", "exe, msi, zip, rar, 7z e iso con más de 90 días"),
            "arquivos": shown,
            "mostrando": shown.len(),
        },
        "observacao": tr!(
            "Read-only: nothing was deleted. The paths in \"arquivos\" are the real ones; use exactly those. Hidden folders, AppData and files that are only in the cloud are left out of the totals (what is only in the cloud shows up in so_na_nuvem_gb and doesn't take up disk space).",
            "Somente leitura: nada foi apagado. Os caminhos de \"arquivos\" são os de verdade; use exatamente esses. Pastas ocultas, AppData e arquivos que estão só na nuvem ficam fora das contas (o que está só na nuvem aparece em so_na_nuvem_gb e não ocupa o disco).",
            "Solo lectura: no se borró nada. Las rutas de \"arquivos\" son las reales; usa exactamente esas. Las carpetas ocultas, AppData y los archivos que están solo en la nube quedan fuera de las cuentas (lo que está solo en la nube aparece en so_na_nuvem_gb y no ocupa el disco)."
        ),
    })
}

pub fn net_adapters() -> Value {
    let Ok(networks) = Networks::new_with_refreshed_list() else {
        return json!({ "erro": tr!("I couldn't read the network adapters.", "Não consegui ler os adaptadores de rede.", "No pude leer los adaptadores de red.") });
    };
    let list: Vec<Value> = networks
        .iter()
        .filter(|(_, d)| d.total_received() > 0 || d.total_transmitted() > 0)
        .map(|(name, d)| {
            let ips: Vec<String> = d.ip_networks().iter().map(|ip| ip.addr.to_string()).filter(|ip| !ip.starts_with("fe80")).collect();
            json!({ "adaptador": name.to_string_lossy(), "enderecos": ips, "recebido_mb": d.total_received() / (1024 * 1024), "enviado_mb": d.total_transmitted() / (1024 * 1024) })
        })
        .collect();
    json!({ "adaptadores_em_uso": list })
}

pub fn net_dns() -> Value {
    let hosts = ["google.com", "cloudflare.com", "gov.br", "microsoft.com"];
    let results: Vec<Value> = hosts
        .iter()
        .map(|host| {
            let t = Instant::now();
            match (*host, 443).to_socket_addrs() {
                Ok(mut addrs) => json!({ "site": host, "ok": addrs.next().is_some(), "ms": t.elapsed().as_millis() }),
                Err(e) => json!({ "site": host, "ok": false, "erro": e.to_string() }),
            }
        })
        .collect();
    json!({ "resolucao_de_nomes": results })
}

pub fn net_ping() -> Value {
    let targets = [("Cloudflare", "1.1.1.1:443"), ("Google", "8.8.8.8:443"), ("Quad9", "9.9.9.9:443")];
    let results: Vec<Value> = targets
        .iter()
        .map(|(name, addr)| {
            let addr = addr.parse().expect("endereço fixo");
            let mut times = vec![];
            let mut failures = 0;
            for _ in 0..4 {
                let t = Instant::now();
                match TcpStream::connect_timeout(&addr, Duration::from_secs(2)) {
                    Ok(_) => times.push(t.elapsed().as_millis() as u64),
                    Err(_) => failures += 1,
                }
            }
            let avg = if times.is_empty() { None } else { Some(times.iter().sum::<u64>() / times.len() as u64) };
            json!({ "destino": name, "media_ms": avg, "max_ms": times.iter().max(), "falhas": failures, "tentativas": 4 })
        })
        .collect();
    json!({
        "metodo": tr!(
            "time to open a connection (TCP 443), not an ICMP ping",
            "tempo para abrir uma conexão (TCP 443), não é ping ICMP",
            "tiempo para abrir una conexión (TCP 443), no es ping ICMP"
        ),
        "resultados": results
    })
}

/// Qualquer ferramenta dos MCPs embutidos, com os argumentos que o modelo mandou.
pub fn run_with(name: &str, args: &Value) -> Result<Value, String> {
    match name {
        "pc_overview" => pc_overview(),
        "pc_startup" => Ok(pc_startup()),
        "pc_stability" => pc_stability(),
        "files_scan" => Ok(files_scan()),
        "files_duplicates" => files::duplicates(args),
        "files_to_recycle_bin" => files::to_recycle_bin(args),
        "files_copy" => files::copy(args),
        "net_adapters" => Ok(net_adapters()),
        "net_dns" => Ok(net_dns()),
        "net_ping" => Ok(net_ping()),
        "net_speedtest" => net::speedtest(),
        "net_wifi" => net::wifi(),
        "doc_list" => docs::list(args),
        "doc_read" => docs::read(args),
        "printer_list" => printers::list(),
        "printer_queue" => printers::queue(args),
        "printer_clear_queue" => printers::clear_queue(args),
        "link_inspect" => link::inspect(args),
        "link_visit" => link::visit(args),
        "calendar_reminder" => calendar::reminder(args),
        _ => Err(tr!(
            format!("Unknown native tool: {name}"),
            format!("Ferramenta nativa desconhecida: {name}"),
            format!("Herramienta nativa desconocida: {name}")
        )),
    }
}

/// Um cliente HTTP. O reqwest deste app vem com rustls sem provedor de criptografia; o `run` do app já instala o
/// ring, mas as ferramentas também rodam no `--mcp` e nos testes, então garantem por conta própria.
fn http() -> reqwest::ClientBuilder {
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder()
}

/// Um texto obrigatório dos argumentos.
fn arg_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args[key]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| tr!(format!("Missing argument \"{key}\"."), format!("Falta o argumento \"{key}\"."), format!("Falta el argumento \"{key}\".")))
}

/// Uma lista de textos dos argumentos (aceita também um texto só).
fn arg_list(args: &Value, key: &str) -> Vec<String> {
    match &args[key] {
        Value::String(s) if !s.trim().is_empty() => vec![s.trim().to_owned()],
        Value::Array(list) => list.iter().filter_map(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned).collect(),
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_wevtutil_events() {
        let xml = "<Event xmlns='x'><System><EventID>41</EventID><TimeCreated SystemTime='2026-10-01T10:00:00.000Z'/></System></Event>\
                   <Event xmlns='x'><System><EventID Qualifiers='32768'>6008</EventID><TimeCreated SystemTime='2026-09-02T08:00:00Z'/></System>\
                   <EventData><Data>chrome.exe</Data></EventData></Event>";
        let ev = parse_events(xml);
        assert_eq!(ev.len(), 2);
        assert_eq!(ev[0], (41, "2026-10-01".to_string(), None));
        assert_eq!(ev[1], (6008, "2026-09-02".to_string(), Some("chrome.exe".to_string())));
    }

    /// Roda as ferramentas de verdade neste computador: `cargo test -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn print_real_tools() {
        println!("{:#?}", crate::hardware::read());
        for name in ["pc_overview", "pc_startup", "pc_stability", "files_scan", "net_adapters", "net_dns", "net_ping", "net_wifi"] {
            let t = Instant::now();
            let out = run_with(name, &json!({}));
            println!("=== {name} ({} ms)\n{}", t.elapsed().as_millis(), serde_json::to_string_pretty(&out).unwrap());
        }
    }

    /// As ferramentas novas de leitura, de verdade, neste computador (rede inclusa):
    /// `cargo test --lib print_real_builtin_tools -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn print_real_builtin_tools() {
        let docs = user_folder("Documents");
        let calls = [
            ("files_duplicates", json!({})),
            ("net_speedtest", json!({})),
            ("net_wifi", json!({})),
            ("doc_list", json!({})),
            ("printer_list", json!({})),
            ("printer_queue", json!({})),
            ("link_inspect", json!({ "url": "gov.br" })),
            ("link_inspect", json!({ "url": "http://xn--80ak6aa92e.com" })),
        ];
        for (name, args) in calls {
            let t = Instant::now();
            let out = run_with(name, &args);
            println!("=== {name} {args} ({} ms)\n{}", t.elapsed().as_millis(), serde_json::to_string_pretty(&out).unwrap());
            assert!(out.is_ok(), "{name}: {out:?}");
        }
        // O primeiro documento de cada tipo que a lista achar.
        let list = run_with("doc_list", &json!({})).unwrap();
        let mut seen = std::collections::HashSet::new();
        for doc in list["documentos"].as_array().unwrap() {
            let kind = doc["tipo"].as_str().unwrap().to_owned();
            if !seen.insert(kind.clone()) {
                continue;
            }
            let out = run_with("doc_read", &json!({ "arquivo": doc["caminho"], "max_linhas": 5 }));
            let shown = out.as_ref().map(|v| {
                let mut v = v.clone();
                let mut text = v["texto"].as_str().unwrap_or_default().to_owned();
                clip_chars(&mut text, 300);
                v["texto"] = json!(text);
                v
            });
            println!("=== doc_read {kind} {}\n{}", doc["caminho"], serde_json::to_string_pretty(&shown).unwrap());
        }
        println!("Documentos: {}", tidy(&docs));
    }

    #[test]
    fn dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(days_from_civil(2024, 2, 29)), (2024, 2, 29));
        assert_eq!(days_from_civil(2026, 12, 4) - days_from_civil(2026, 1, 1), 337);
        assert_eq!(ymd(UNIX_EPOCH + Duration::from_secs(86_400 * 365)), "1971-01-01");
    }

    #[test]
    fn paths() {
        assert!(is_within(Path::new(r"C:\Users\Ana\Docs\a.txt"), Path::new(r"c:\users\ana")));
        assert!(is_within(Path::new(r"C:\Users\Ana"), Path::new(r"C:\Users\Ana\")));
        assert!(!is_within(Path::new(r"C:\Users\Anabela\a.txt"), Path::new(r"C:\Users\Ana")));
        let home = Path::new(r"C:\Users\Ana");
        assert!(is_private_config(Path::new(r"C:\Users\Ana\AppData\Roaming\x.json"), home));
        assert!(is_private_config(Path::new(r"C:\Users\Ana\.ssh\id_rsa"), home));
        assert!(!is_private_config(Path::new(r"C:\Users\Ana\Documents\nota.txt"), home));
        assert_eq!(user_path("~\\Downloads\\a.pdf"), home_join(&["Downloads", "a.pdf"]));
        assert!(readable(r"C:\Windows\win.ini").is_err());
        assert!(readable(r"\\servidor\pasta\a.txt").unwrap_err().contains("network"));
        assert!(readable("//servidor/pasta/a.txt").unwrap_err().contains("network"));
        assert!(readable(r"\\?\UNC\servidor\pasta\a.txt").unwrap_err().contains("network"));
        assert!(readable("relativo.txt").is_err());
        assert!(readable("~/.ssh/id_rsa").is_err());
        // Em outro disco também valem as pastas privadas.
        if std::env::var("SystemDrive").is_ok_and(|d| d.eq_ignore_ascii_case("C:")) {
            assert!(forbidden_place(Path::new(r"D:\$RECYCLE.BIN\S-1-5\a.txt")).is_some());
            assert!(forbidden_place(Path::new(r"E:\Backup\.ssh\id_rsa")).is_some());
            assert!(forbidden_place(Path::new(r"E:\System Volume Information\x")).is_some());
            assert!(forbidden_place(Path::new(r"E:\Fotos\2024\a.jpg")).is_none());
            assert!(forbidden_place(Path::new(r"C:\Temp\a.txt")).is_some());
        }
    }

    #[test]
    fn driver_versions() {
        assert_eq!(driver_version("NVIDIA GeForce RTX 4060", "32.0.15.6094"), "560.94");
        assert_eq!(driver_version("AMD Radeon RX 7600", "31.0.24027.1012"), "31.0.24027.1012");
        assert_eq!(driver_version("NVIDIA GeForce GT 710", "lixo"), "lixo");
    }

    fn home_join(parts: &[&str]) -> PathBuf {
        parts.iter().fold(home(), |p, part| p.join(part))
    }
}
