//! Impressoras do Windows: quais existem, o que está na fila e limpar uma fila travada. Tudo pelo PowerShell
//! (`Get-Printer`, `Get-PrintJob`, `Remove-PrintJob`), que é o que o próprio Windows usa.

use std::time::Duration;

use serde_json::{Value, json};

use super::arg_str;

/// Roda um script do PowerShell sem janela e devolve o JSON que ele imprime. O nome da impressora entra por
/// variável de ambiente (`DOABLE_PRINTER`), nunca colado no texto do script: um nome com aspas ou `;` não vira
/// comando.
#[cfg(windows)]
fn powershell(script: &str, printer: Option<&str>) -> Result<Value, String> {
    use std::{io::Read, os::windows::process::CommandExt, process::Stdio};

    use base64::Engine;

    let full = format!("$ProgressPreference='SilentlyContinue'\n[Console]::OutputEncoding=[System.Text.Encoding]::UTF8\n{script}");
    let utf16: Vec<u8> = full.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let mut cmd = std::process::Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"])
        .arg(base64::engine::general_purpose::STANDARD.encode(utf16))
        .creation_flags(crate::process::NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    match printer {
        Some(name) => cmd.env("DOABLE_PRINTER", name),
        None => cmd.env_remove("DOABLE_PRINTER"),
    };
    let mut child = cmd.spawn().map_err(|e| format!("Não consegui abrir o PowerShell: {e}"))?;
    let mut stdout = child.stdout.take().ok_or("sem stdout")?;
    let mut stderr = child.stderr.take().ok_or("sem stderr")?;
    let out = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stdout.read_to_string(&mut s);
        s
    });
    let err = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });
    // Uma impressora de rede desligada pode deixar o spooler pensando por muito tempo.
    let deadline = std::time::Instant::now() + Duration::from_secs(45);
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if std::time::Instant::now() > deadline {
            let _ = child.kill();
            return Err("O Windows demorou demais para responder sobre as impressoras (o serviço de impressão pode estar travado).".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();
    let text = stdout.trim().trim_start_matches('\u{feff}');
    if text.is_empty() {
        let reason = stderr.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("sem resposta").to_owned();
        return Err(if status.success() { "O PowerShell não respondeu nada.".into() } else { format!("O Windows recusou: {reason}") });
    }
    serde_json::from_str(text).map_err(|_| format!("Resposta inesperada do PowerShell: {}", text.chars().take(200).collect::<String>()))
}

#[cfg(not(windows))]
fn powershell(_: &str, _: Option<&str>) -> Result<Value, String> {
    Err("Disponível só no Windows nesta versão.".into())
}

const LIST: &str = r#"
$default = (Get-CimInstance -ClassName Win32_Printer -Filter 'Default=TRUE' -ErrorAction SilentlyContinue | Select-Object -First 1).Name
$list = @(foreach ($p in Get-Printer -ErrorAction Stop) {
  $jobs = @(Get-PrintJob -PrinterName $p.Name -ErrorAction SilentlyContinue).Count
  [pscustomobject]@{ nome = $p.Name; padrao = ($p.Name -eq $default); status = [string]$p.PrinterStatus; porta = $p.PortName; driver = $p.DriverName; compartilhada = [bool]$p.Shared; tipo = [string]$p.Type; trabalhos = $jobs }
})
ConvertTo-Json -InputObject $list -Depth 3 -Compress
"#;

const QUEUE: &str = r#"
$names = if ($env:DOABLE_PRINTER) { @($env:DOABLE_PRINTER) } else { @(Get-Printer -ErrorAction Stop | ForEach-Object { $_.Name }) }
$jobs = @(foreach ($n in $names) { foreach ($j in @(Get-PrintJob -PrinterName $n -ErrorAction SilentlyContinue)) {
  [pscustomobject]@{ impressora = $n; id = $j.Id; documento = $j.DocumentName; dono = $j.UserName; status = [string]$j.JobStatus; paginas = $j.TotalPages; impressas = $j.PagesPrinted; tamanho_kb = [math]::Round($j.Size / 1KB); enviado = $(if ($j.SubmittedTime) { $j.SubmittedTime.ToString('yyyy-MM-dd HH:mm') } else { $null }) }
} })
ConvertTo-Json -InputObject $jobs -Depth 3 -Compress
"#;

const CLEAR: &str = r#"
$n = $env:DOABLE_PRINTER
$result = @(foreach ($j in @(Get-PrintJob -PrinterName $n -ErrorAction Stop)) {
  try { Remove-PrintJob -InputObject $j -ErrorAction Stop; [pscustomobject]@{ id = $j.Id; documento = $j.DocumentName; dono = $j.UserName; ok = $true; erro = $null } }
  catch { [pscustomobject]@{ id = $j.Id; documento = $j.DocumentName; dono = $j.UserName; ok = $false; erro = $_.Exception.Message } }
})
ConvertTo-Json -InputObject $result -Depth 3 -Compress
"#;

/// O estado da impressora como o Windows chama (`PrinterStatus`), em português.
fn printer_status(raw: &str) -> String {
    let words: Vec<&str> = raw
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| match s {
            "Normal" | "0" => "pronta",
            "Paused" => "pausada",
            "Error" => "com erro",
            "PendingDeletion" => "sendo removida",
            "PaperJam" => "papel atolado",
            "PaperOut" => "sem papel",
            "ManualFeed" => "esperando papel na alimentação manual",
            "PaperProblem" => "problema com o papel",
            "Offline" => "desligada ou desconectada",
            "IOActive" | "Busy" | "Processing" => "ocupada",
            "Printing" => "imprimindo",
            "OutputBinFull" => "bandeja de saída cheia",
            "NotAvailable" => "indisponível",
            "Waiting" => "esperando",
            "Initializing" | "WarmingUp" => "iniciando",
            "TonerLow" => "toner ou tinta acabando",
            "NoToner" => "sem toner ou tinta",
            "PagePunt" => "não conseguiu imprimir a página",
            "UserIntervention" => "precisa de alguém na impressora",
            "OutOfMemory" => "sem memória",
            "DoorOpen" => "tampa aberta",
            "ServerUnknown" => "servidor desconhecido",
            "PowerSave" => "economia de energia",
            other => other,
        })
        .collect();
    if words.is_empty() { "pronta".into() } else { words.join(", ") }
}

fn job_status(raw: &str) -> String {
    let words: Vec<&str> = raw
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "Normal")
        .map(|s| match s {
            "Paused" => "pausado",
            "Error" => "com erro",
            "Deleting" => "sendo cancelado",
            "Spooling" => "preparando",
            "Printing" => "imprimindo",
            "Offline" => "impressora desconectada",
            "PaperOut" => "sem papel",
            "Printed" | "Complete" => "impresso",
            "Deleted" => "cancelado",
            "Blocked" => "bloqueado",
            "UserIntervention" => "precisa de alguém na impressora",
            "Restarted" => "reiniciado",
            "Retained" => "guardado",
            "RenderingLocally" => "preparando no computador",
            other => other,
        })
        .collect();
    if words.is_empty() { "na fila".into() } else { words.join(", ") }
}

/// Impressoras que só existem no computador (PDF, OneNote, fax): não têm papel nem fila travada de verdade.
fn is_virtual(p: &Value) -> bool {
    let text = format!("{} {} {}", p["nome"].as_str().unwrap_or(""), p["driver"].as_str().unwrap_or(""), p["porta"].as_str().unwrap_or("")).to_lowercase();
    ["print to pdf", "xps", "onenote", "fax", "portprompt:", "nul:"].iter().any(|k| text.contains(k))
}

fn as_list(v: Value) -> Vec<Value> {
    match v {
        Value::Array(list) => list,
        Value::Null => vec![],
        other => vec![other],
    }
}

fn printers() -> Result<Vec<Value>, String> {
    Ok(as_list(powershell(LIST, None)?)
        .into_iter()
        .map(|mut p| {
            p["status"] = json!(printer_status(p["status"].as_str().unwrap_or("")));
            p["virtual"] = json!(is_virtual(&p));
            p
        })
        .collect())
}

/// O nome exato de uma impressora que existe, ou um erro com as que existem.
fn existing(name: &str) -> Result<String, String> {
    let all = printers()?;
    let names: Vec<&str> = all.iter().filter_map(|p| p["nome"].as_str()).collect();
    names
        .iter()
        .find(|n| **n == name)
        .map(|n| n.to_string())
        .ok_or_else(|| format!("Não existe impressora chamada \"{name}\". As que existem: {}.", names.join(", ")))
}

pub fn list() -> Result<Value, String> {
    let all = printers()?;
    let default = all.iter().find(|p| p["padrao"] == json!(true)).and_then(|p| p["nome"].as_str()).map(str::to_owned);
    Ok(json!({
        "impressoras": all,
        "quantidade": all.len(),
        "padrao": default,
        "observacao": "\"virtual\" marca impressoras que só existem no computador (Microsoft Print to PDF, OneNote, fax).",
    }))
}

pub fn queue(args: &Value) -> Result<Value, String> {
    let only = match args["impressora"].as_str().map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => Some(existing(name)?),
        None => None,
    };
    let jobs: Vec<Value> = as_list(powershell(QUEUE, only.as_deref())?)
        .into_iter()
        .map(|mut j| {
            j["status"] = json!(job_status(j["status"].as_str().unwrap_or("")));
            j
        })
        .collect();
    let stuck = jobs.iter().filter(|j| j["status"].as_str().is_some_and(|s| s.contains("erro") || s.contains("bloqueado") || s.contains("precisa"))).count();
    Ok(json!({
        "impressora": only,
        "trabalhos": jobs,
        "quantidade": jobs.len(),
        "com_problema": stuck,
    }))
}

pub fn clear_queue(args: &Value) -> Result<Value, String> {
    let name = existing(arg_str(args, "impressora")?)?;
    let results = as_list(powershell(CLEAR, Some(&name))?);
    let removed: Vec<&Value> = results.iter().filter(|r| r["ok"] == json!(true)).collect();
    let failed: Vec<Value> =
        results.iter().filter(|r| r["ok"] != json!(true)).map(|r| json!({ "documento": r["documento"], "dono": r["dono"], "erro": r["erro"] })).collect();
    let denied = failed.iter().any(|f| {
        let e = f["erro"].as_str().unwrap_or("").to_lowercase();
        ["access", "acesso", "denied", "negado", "0x80070005", "permiss"].iter().any(|k| e.contains(k))
    });
    let remaining = as_list(powershell(QUEUE, Some(&name)).unwrap_or(Value::Null)).len();
    let note = if results.is_empty() {
        "A fila já estava vazia.".to_owned()
    } else if denied {
        "Alguns trabalhos não saíram por falta de permissão: são de outro usuário ou precisam do Windows como administrador. Reiniciar o computador (ou o serviço Spooler de Impressão, como administrador) limpa o que sobrou.".to_owned()
    } else if remaining > 0 {
        "Ainda há trabalhos na fila: o Windows pode levar alguns segundos para tirar os que estavam imprimindo. Se continuarem, desligue e ligue a impressora."
            .to_owned()
    } else {
        "A fila ficou vazia.".to_owned()
    };
    Ok(json!({
        "impressora": name,
        "removidos": removed.len(),
        "documentos_removidos": removed.iter().map(|r| r["documento"].clone()).collect::<Vec<_>>(),
        "falhas": failed,
        "restantes_na_fila": remaining,
        "observacao": note,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn statuses_in_portuguese() {
        assert_eq!(printer_status("Normal"), "pronta");
        assert_eq!(printer_status("Offline, Error"), "desligada ou desconectada, com erro");
        assert_eq!(printer_status(""), "pronta");
        assert_eq!(job_status("Normal"), "na fila");
        assert_eq!(job_status("Error, Printing"), "com erro, imprimindo");
        assert!(is_virtual(&json!({ "nome": "Microsoft Print to PDF", "driver": "x", "porta": "PORTPROMPT:" })));
        assert!(!is_virtual(&json!({ "nome": "HP DeskJet", "driver": "HP", "porta": "WSD-123" })));
    }
}
