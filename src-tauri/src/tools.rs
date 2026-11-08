//! Ferramentas nativas que o agente local pode chamar.
//!
//! Todas só leem: nenhuma altera, apaga ou envia nada. As ferramentas que mudariam o computador continuam
//! simuladas no front, atrás de um pedido de confirmação.

use std::{
    collections::HashMap,
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime},
};

use serde_json::{Value, json};
use sysinfo::{Disks, Networks, ProcessesToUpdate, System};

const GB: f64 = 1024.0 * 1024.0 * 1024.0;

fn gb(bytes: u64) -> f64 {
    (bytes as f64 / GB * 10.0).round() / 10.0
}

/// Troca o começo da pasta do usuário por `~`, para o modelo não precisar ver o nome da conta.
fn tidy(path: &Path) -> String {
    tidy_str(&path.display().to_string())
}

fn tidy_str(text: &str) -> String {
    let text = text.to_owned();
    match std::env::var("USERPROFILE") {
        Ok(home) if !home.is_empty() && text.to_lowercase().starts_with(&home.to_lowercase()) => format!("~{}", &text[home.len()..]),
        _ => text,
    }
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
    Ok(json!({
        "sistema": System::long_os_version().ok(),
        "processador": sys.cpus().first().map(|c| c.brand().trim().to_owned()),
        "nucleos_logicos": sys.cpus().len(),
        "memoria_total_gb": gb(total),
        "memoria_em_uso_gb": gb(used),
        "memoria_em_uso_pct": if total > 0 { (used as f64 / total as f64 * 100.0).round() } else { 0.0 },
        "ligado_ha_horas": System::uptime().unwrap_or(0) / 3600,
        "discos": disks,
        "programas_que_mais_usam_memoria": top,
    }))
}

#[cfg(windows)]
pub fn pc_startup() -> Value {
    use winreg::{RegKey, enums::*};

    let run = r"Software\Microsoft\Windows\CurrentVersion\Run";
    let sources = [
        (HKEY_CURRENT_USER, run, "só este usuário", r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"),
        (HKEY_LOCAL_MACHINE, run, "todos os usuários", r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"),
        (
            HKEY_LOCAL_MACHINE,
            r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run",
            "todos os usuários",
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
            if command.len() > 160 {
                command.truncate(160);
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
            items.push(json!({ "programa": name.trim_end_matches(".lnk"), "comando": tidy(&entry.path()), "para": "pasta Inicializar", "ativo": true }));
        }
    }
    let active = items.iter().filter(|i| i["ativo"] == json!(true)).count();
    json!({ "total": items.len(), "ativos": active, "programas": items })
}

#[cfg(not(windows))]
pub fn pc_startup() -> Value {
    json!({ "erro": "Disponível só no Windows nesta versão." })
}

#[cfg(windows)]
fn wevtutil(log: &str, query: &str, max: u32) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = std::process::Command::new("wevtutil")
        .args(["qe", log, &format!("/q:{query}"), &format!("/c:{max}"), "/rd:true", "/f:xml"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Não consegui ler o log de eventos: {e}"))?;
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
    // 90 dias em milissegundos.
    let system = wevtutil("System", "*[System[(EventID=41 or EventID=6008 or EventID=1001) and TimeCreated[timediff(@SystemTime) <= 7776000000]]]", 300)?;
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
        "periodo": "últimos 90 dias",
        "telas_azuis": count(1001),
        "datas_telas_azuis": dates(1001),
        "reinicios_sem_desligar_direito": count(41),
        "desligamentos_inesperados": count(6008),
        "datas_desligamentos": dates(41),
        "programas_que_mais_fecharam_com_erro_30_dias": crashes.into_iter().take(5).map(|(p, n)| json!({ "programa": p, "vezes": n })).collect::<Vec<_>>(),
    }))
}

#[cfg(not(windows))]
pub fn pc_stability() -> Result<Value, String> {
    Ok(json!({ "erro": "Disponível só no Windows nesta versão." }))
}

struct Walk {
    bytes: u64,
    files: u64,
    partial: bool,
    largest: Vec<(u64, PathBuf, Option<SystemTime>)>,
    old_installers: (u64, u64),
}

fn is_reparse(meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        meta.file_type().is_symlink()
    }
}

fn walk(root: &Path, budget: Duration, installers: bool) -> Walk {
    let started = Instant::now();
    let mut w = Walk { bytes: 0, files: 0, partial: false, largest: vec![], old_installers: (0, 0) };
    let mut stack = vec![root.to_path_buf()];
    let old = SystemTime::now() - Duration::from_secs(90 * 86_400);
    while let Some(dir) = stack.pop() {
        if started.elapsed() > budget {
            w.partial = true;
            break;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else { continue };
            if is_reparse(&meta) {
                continue;
            }
            if meta.is_dir() {
                stack.push(entry.path());
            } else {
                let size = meta.len();
                w.bytes += size;
                w.files += 1;
                let modified = meta.modified().ok();
                if size > 50 * 1024 * 1024 {
                    w.largest.push((size, entry.path(), modified));
                }
                if installers && modified.is_some_and(|m| m < old) {
                    let ext = entry.path().extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
                    if matches!(ext.as_str(), "exe" | "msi" | "zip" | "rar" | "7z" | "iso") {
                        w.old_installers.0 += 1;
                        w.old_installers.1 += size;
                    }
                }
            }
        }
    }
    w
}

pub fn files_scan() -> Value {
    let home = std::env::var("USERPROFILE").map(PathBuf::from).unwrap_or_default();
    let mut folders: Vec<(&str, PathBuf)> =
        ["Downloads", "Desktop", "Documents", "Pictures", "Videos", "Music"].into_iter().map(|n| (n, home.join(n))).collect();
    if let Ok(temp) = std::env::var("TEMP") {
        folders.push(("Temporários (TEMP)", PathBuf::from(temp)));
    }
    let mut out = vec![];
    let mut largest = vec![];
    let mut installers = (0, 0);
    for (name, path) in folders {
        if !path.exists() {
            continue;
        }
        let w = walk(&path, Duration::from_secs(4), name == "Downloads");
        if name == "Downloads" {
            installers = w.old_installers;
        }
        largest.extend(w.largest);
        out.push(json!({ "pasta": name, "caminho": tidy(&path), "tamanho_gb": gb(w.bytes), "arquivos": w.files, "contagem_parcial": w.partial }));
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
    json!({
        "pastas": out,
        "maiores_arquivos": largest,
        "instaladores_antigos_em_downloads": { "quantidade": installers.0, "tamanho_gb": gb(installers.1), "criterio": "exe, msi, zip, rar, 7z e iso com mais de 90 dias" },
        "observacao": "Somente leitura: nada foi apagado.",
    })
}

pub fn net_adapters() -> Value {
    let Ok(networks) = Networks::new_with_refreshed_list() else { return json!({ "erro": "Não consegui ler os adaptadores de rede." }) };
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
    json!({ "metodo": "tempo para abrir uma conexão (TCP 443), não é ping ICMP", "resultados": results })
}

pub fn run(name: &str) -> Result<Value, String> {
    match name {
        "pc_overview" => pc_overview(),
        "pc_startup" => Ok(pc_startup()),
        "pc_stability" => pc_stability(),
        "files_scan" => Ok(files_scan()),
        "net_adapters" => Ok(net_adapters()),
        "net_dns" => Ok(net_dns()),
        "net_ping" => Ok(net_ping()),
        _ => Err(format!("Ferramenta nativa desconhecida: {name}")),
    }
}

#[tauri::command]
pub async fn run_native_tool(name: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run(&name)).await.map_err(|e| e.to_string())?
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
        for name in ["pc_overview", "pc_startup", "pc_stability", "files_scan", "net_adapters", "net_dns", "net_ping"] {
            let t = Instant::now();
            let out = run(name);
            println!("=== {name} ({} ms)\n{}", t.elapsed().as_millis(), serde_json::to_string_pretty(&out).unwrap());
        }
    }

    #[test]
    fn unknown_tool_is_rejected() {
        assert!(run("files_to_recycle_bin").is_err());
    }
}
