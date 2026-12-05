//! Teste de velocidade da internet contra os servidores da Cloudflare (os mesmos de speed.cloudflare.com).

use std::time::{Duration, Instant};

use futures_util::future::join_all;
use serde_json::{Value, json};

const BASE: &str = "https://speed.cloudflare.com";
/// Quatro conexões ao mesmo tempo: uma só não enche uma fibra de 500 Mbps, e o resultado sairia baixo.
const STREAMS: usize = 4;
const DOWN_BYTES: usize = 6_000_000;
const UP_BYTES: usize = 1_250_000;

fn client() -> Result<reqwest::Client, String> {
    super::http().user_agent(concat!("Doable/", env!("CARGO_PKG_VERSION"))).timeout(Duration::from_secs(45)).build().map_err(|e| e.to_string())
}

/// O tempo que a Cloudflare levou do lado dela (`server-timing: cfSpeedEdge;dur=3, cfSpeedWorker;dur=31`), somado,
/// para tirar da latência: o que sobra é o caminho de ida e volta.
fn server_ms(resp: &reqwest::Response) -> f64 {
    server_timing_total(resp.headers().get_all("server-timing").iter().filter_map(|v| v.to_str().ok()))
}

fn server_timing_total<'a>(values: impl Iterator<Item = &'a str>) -> f64 {
    values
        .flat_map(|v| v.split(','))
        .filter_map(|metric| metric.split(';').find_map(|p| p.trim().strip_prefix("dur=")).and_then(|d| d.trim().parse::<f64>().ok()))
        .sum()
}

async fn download(client: &reqwest::Client) -> Result<usize, String> {
    let mut resp =
        client.get(format!("{BASE}/__down?bytes={DOWN_BYTES}")).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
    let mut total = 0;
    while let Some(chunk) = resp.chunk().await.map_err(|e| e.to_string())? {
        total += chunk.len();
    }
    Ok(total)
}

async fn upload(client: &reqwest::Client) -> Result<usize, String> {
    client
        .post(format!("{BASE}/__up"))
        .header("content-type", "application/octet-stream")
        .body(vec![0u8; UP_BYTES])
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    Ok(UP_BYTES)
}

fn mbps(bytes: usize, elapsed: Duration) -> f64 {
    let secs = elapsed.as_secs_f64().max(0.001);
    (bytes as f64 * 8.0 / secs / 1_000_000.0 * 10.0).round() / 10.0
}

async fn measure() -> Result<Value, String> {
    let client = client()?;
    // A primeira abre a conexão (DNS, TLS) e não conta. As outras reaproveitam a mesma conexão.
    let first = client.get(format!("{BASE}/__down?bytes=0")).send().await.map_err(|e| format!("Não consegui falar com a Cloudflare: {e}"))?;
    // O código do datacenter que respondeu, como "GRU" (São Paulo).
    let place = ["colo", "cf-meta-colo"].iter().find_map(|h| first.headers().get(*h)?.to_str().ok().map(|c| format!("datacenter {c}"))).unwrap_or_default();
    let mut pings = vec![];
    for _ in 0..8 {
        let t = Instant::now();
        let Ok(resp) = client.get(format!("{BASE}/__down?bytes=0")).send().await else { continue };
        let ms = t.elapsed().as_secs_f64() * 1000.0 - server_ms(&resp);
        let _ = resp.bytes().await;
        pings.push(ms.max(0.0));
    }
    pings.sort_by(f64::total_cmp);
    let latency = pings.get(pings.len() / 2).copied();
    // Variação (jitter): a média da diferença entre medidas seguidas.
    let jitter = (pings.len() > 1).then(|| pings.windows(2).map(|w| (w[1] - w[0]).abs()).sum::<f64>() / (pings.len() - 1) as f64);

    let t = Instant::now();
    let down: Vec<_> = join_all((0..STREAMS).map(|_| download(&client))).await;
    let down_time = t.elapsed();
    let down_bytes: usize = down.iter().filter_map(|r| r.as_ref().ok()).sum();
    if down_bytes == 0 {
        let reason = down.into_iter().find_map(Result::err).unwrap_or_default();
        return Err(format!("O download de teste falhou: {reason}"));
    }

    let t = Instant::now();
    let up: Vec<_> = join_all((0..STREAMS).map(|_| upload(&client))).await;
    let up_time = t.elapsed();
    let up_bytes: usize = up.iter().filter_map(|r| r.as_ref().ok()).sum();

    let round = |v: f64| (v * 10.0).round() / 10.0;
    Ok(json!({
        "download_mbps": mbps(down_bytes, down_time),
        "upload_mbps": (up_bytes > 0).then(|| mbps(up_bytes, up_time)),
        "latencia_ms": latency.map(round),
        "variacao_ms": jitter.map(round),
        "baixado_mb": round(down_bytes as f64 / 1_000_000.0),
        "enviado_mb": round(up_bytes as f64 / 1_000_000.0),
        "conexoes_simultaneas": STREAMS,
        "servidor": "medido pela Cloudflare (speed.cloudflare.com)",
        "local_do_servidor": (!place.is_empty()).then_some(place),
        "falhas": down.iter().chain(up.iter()).filter(|r| r.is_err()).count(),
        "observacao": "Mede a internet deste computador agora, incluindo o Wi-Fi. Outros aparelhos usando a rede ao mesmo tempo puxam o resultado para baixo.",
    }))
}

pub fn speedtest() -> Result<Value, String> {
    tauri::async_runtime::block_on(measure())
}

/// Um adaptador Wi-Fi como o `netsh wlan show interfaces` descreve.
#[derive(Debug, Default, PartialEq)]
pub struct Wifi {
    pub adapter: Option<String>,
    pub description: Option<String>,
    pub connected: bool,
    pub ssid: Option<String>,
    pub signal: Option<u32>,
    pub rssi: Option<i32>,
    pub band: Option<String>,
    pub channel: Option<u32>,
    pub radio: Option<String>,
    pub receive_mbps: Option<f64>,
    pub transmit_mbps: Option<f64>,
    pub authentication: Option<String>,
}

fn plain(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' => 'a',
            'é' | 'ê' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' => 'o',
            'ú' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

fn mbps_value(text: &str) -> Option<f64> {
    text.trim().replace(',', ".").parse::<f64>().ok().filter(|n| n.is_finite())
}

/// "5 GHz", "2,4 GHz", "2.4GHz" → o texto em português ("2,4 GHz").
fn band(text: &str) -> Option<String> {
    let lower = text.trim().to_lowercase();
    let number = lower.strip_suffix("ghz")?.trim().replace(',', ".");
    let ghz: f64 = number.parse().ok()?;
    (ghz > 0.0).then(|| format!("{} GHz", number.trim_end_matches(".0")).replace('.', ","))
}

/// O texto do `netsh wlan show interfaces`. Os rótulos vêm traduzidos ("Signal" ou "Sinal", "Channel" ou "Canal"),
/// e até o acento pode chegar estragado pela página de código do console; por isso o que dá é reconhecido pelo
/// formato do valor (porcentagem, "GHz", "802.11"), e o resto por pedaços de rótulo em português e inglês.
pub fn parse_wlan(text: &str) -> Vec<Wifi> {
    let mut list: Vec<Wifi> = vec![];
    let mut first_key: Option<String> = None;
    let mut rates = 0;
    for line in text.lines() {
        // As linhas de dados são recuadas; o cabeçalho ("Há 1 interface no sistema:") não.
        if !line.starts_with([' ', '\t']) {
            continue;
        }
        let Some((key, value)) = line.split_once(':') else { continue };
        let (key, value) = (plain(key.trim()), value.trim());
        if key.is_empty() {
            continue;
        }
        // A primeira chave de cada bloco (Nome/Name) abre um adaptador novo.
        if first_key.is_none() {
            first_key = Some(key.clone());
        }
        if first_key.as_deref() == Some(key.as_str()) {
            list.push(Wifi { adapter: Some(value.to_owned()).filter(|v| !v.is_empty()), ..Wifi::default() });
            rates = 0;
            continue;
        }
        let Some(w) = list.last_mut() else { continue };
        let filled = Some(value.to_owned()).filter(|v| !v.is_empty());
        if key == "ssid" {
            w.ssid = filled;
            w.connected = w.ssid.is_some();
        } else if key.contains("bssid") || key.contains("guid") {
        } else if let Some(pct) = value.strip_suffix('%').and_then(|p| p.trim().parse::<u32>().ok()) {
            w.signal = Some(pct.min(100));
        } else if key == "rssi" {
            w.rssi = value.parse().ok();
        } else if let Some(b) = band(value) {
            w.band = Some(b);
        } else if value.starts_with("802.11") {
            w.radio = Some(value.to_owned());
        } else if key.contains("mbps") {
            // Recepção vem antes de transmissão; os rótulos confirmam quando chegam legíveis.
            let receive = key.contains("rece") || key.contains("receive") || (rates == 0 && !key.contains("transm"));
            if receive {
                w.receive_mbps = mbps_value(value);
            } else {
                w.transmit_mbps = mbps_value(value);
            }
            rates += 1;
        } else if (key.starts_with("canal") || key.starts_with("channel") || key.starts_with("kanal")) && value.chars().all(|c| c.is_ascii_digit()) {
            w.channel = value.parse().ok();
        } else if key.starts_with("descri") {
            w.description = filled;
        } else if key.starts_with("autentica") || key.starts_with("authentication") {
            w.authentication = filled;
        }
    }
    list
}

/// O nome comercial da geração do Wi-Fi.
fn generation(radio: &str, band: Option<&str>) -> Option<&'static str> {
    Some(match radio.trim_start_matches("802.11") {
        "be" => "Wi-Fi 7",
        "ax" if band.is_some_and(|b| b.starts_with('6')) => "Wi-Fi 6E",
        "ax" => "Wi-Fi 6",
        "ac" => "Wi-Fi 5",
        "n" => "Wi-Fi 4",
        "g" | "a" | "b" => "Wi-Fi antigo (anterior ao Wi-Fi 4)",
        _ => return None,
    })
}

fn signal_words(pct: u32) -> &'static str {
    match pct {
        80.. => "excelente",
        60..=79 => "bom",
        40..=59 => "razoável",
        _ => "fraco",
    }
}

fn wifi_json(w: &Wifi) -> Value {
    // Sem a linha de faixa (Windows antigo), o canal diz: até 14 é 2,4 GHz. Acima pode ser 5 ou 6 GHz.
    let band = w.band.clone().or_else(|| w.channel.map(|c| if c <= 14 { "2,4 GHz".into() } else { "5 GHz (ou 6 GHz)".into() }));
    json!({
        "adaptador": w.adapter,
        "descricao": w.description,
        "conectado": w.connected,
        "rede": w.ssid,
        "sinal_pct": w.signal,
        "sinal": w.signal.map(signal_words),
        "rssi_dbm": w.rssi,
        "faixa": band,
        "canal": w.channel,
        "padrao": w.radio,
        "geracao": w.radio.as_deref().and_then(|r| generation(r, band.as_deref())),
        "recepcao_mbps": w.receive_mbps,
        "transmissao_mbps": w.transmit_mbps,
        "autenticacao": w.authentication,
    })
}

#[cfg(windows)]
fn netsh_wlan() -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    // `chcp 65001` faz o netsh escrever em UTF-8; sem isso, os acentos vêm na página de código do console.
    let out = std::process::Command::new(super::system32("cmd.exe"))
        .args(["/d", "/c"])
        .raw_arg(r"chcp 65001 >nul & %SystemRoot%\System32\netsh.exe wlan show interfaces")
        .creation_flags(crate::process::NO_WINDOW)
        .output()
        .map_err(|e| format!("Não consegui consultar o Wi-Fi: {e}"))?;
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

#[cfg(not(windows))]
fn netsh_wlan() -> Result<String, String> {
    Err("Disponível só no Windows nesta versão.".into())
}

pub fn wifi() -> Result<Value, String> {
    let text = netsh_wlan()?;
    let list = parse_wlan(&text);
    if list.is_empty() {
        let lower = plain(&text);
        let reason = if lower.contains("location") || lower.contains("localizacao") || (lower.contains("local") && lower.contains("permiss")) {
            "O Windows só mostra os dados do Wi-Fi com a permissão de localização ligada (Configurações > Privacidade e segurança > Localização)."
        } else if lower.contains("wlansvc") {
            "O serviço de Wi-Fi do Windows (Configuração Automática de WLAN) está parado. Quase sempre isso quer dizer que o computador não tem adaptador Wi-Fi e usa cabo de rede."
        } else {
            "Este computador não tem adaptador Wi-Fi, ou ele está desligado ou desativado. Se ele usa cabo de rede, isso é normal."
        };
        let said = text
            .lines()
            .map(str::trim)
            .find(|l| !l.is_empty() && !l.to_lowercase().starts_with("active code page") && !l.to_lowercase().contains("página de código"))
            .map(str::to_owned);
        return Ok(json!({ "tem_wifi": false, "conectado": false, "motivo": reason, "resposta_do_windows": said }));
    }
    let connected = list.iter().any(|w| w.connected);
    let note = match list.iter().find(|w| w.connected).and_then(|w| w.signal) {
        Some(pct) if pct < 40 => "O sinal está fraco: chegar mais perto do roteador ou tirar obstáculos (paredes, espelhos, micro-ondas) costuma ajudar.",
        Some(_) => {
            "A velocidade de recepção e transmissão é a do link entre o computador e o roteador, não a da internet; para a internet, há o teste de velocidade."
        }
        None if !connected => "O Wi-Fi está ligado, mas não conectado a nenhuma rede.",
        None => "",
    };
    Ok(json!({ "tem_wifi": true, "conectado": connected, "interfaces": list.iter().map(wifi_json).collect::<Vec<_>>(), "observacao": note }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_time_is_summed() {
        let headers = ["cfSpeedEdge;dur=3, cfSpeedWorker;dur=31", "cfL4;desc=\"?proto=TCP&rtt=20468\""];
        assert_eq!(server_timing_total(headers.into_iter()), 34.0);
        assert_eq!(server_timing_total(std::iter::empty()), 0.0);
        assert_eq!(mbps(1_000_000, Duration::from_secs(1)), 8.0);
    }

    const EN: &str = "
There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 1234abcd-0000-0000-0000-000000000000
    Physical address       : aa:bb:cc:dd:ee:ff
    Interface type         : Primary
    State                  : connected
    SSID                   : Casa 5G
    AP BSSID               : 11:22:33:44:55:66
    Band                   : 5 GHz
    Channel                : 36
    Connected Akm-cipher   : [ akm = 00-0f-ac:02, cipher = 00-0f-ac:04 ]
    Network type           : Infrastructure
    Radio type             : 802.11ax
    Authentication         : WPA2-Personal
    Cipher                 : CCMP
    Connection mode        : Auto Connect
    Receive rate (Mbps)    : 1201
    Transmit rate (Mbps)   : 960.5
    Signal                 : 92%
    Rssi                   : -45
    Profile                : Casa 5G

    Hosted network status  : Not available
";

    const PT: &str = "
Há 2 interfaces no sistema:

    Nome                   : Wi-Fi
    Descrição              : Realtek RTL8821CE 802.11ac PCIe Adapter
    GUID                   : 5678
    Endereço físico        : aa:bb:cc:dd:ee:00
    Tipo de interface      : Primária
    Estado                 : conectado
    SSID                   : Vivo-Fibra-2.4G
    BSSID do AP            : 11:22:33:44:55:00
    Banda                  : 2,4 GHz
    Canal                  : 6
    Tipo de rede           : Infraestrutura
    Tipo de rádio          : 802.11n
    Autenticação           : WPA2-Personal
    Codificação            : CCMP
    Modo de conexão        : Conexão automática
    Taxa de recepção (Mbps)  : 72,2
    Taxa de transmissão (Mbps) : 65
    Sinal                  : 35%
    Perfil                 : Vivo-Fibra-2.4G

    Nome                   : Wi-Fi 2
    Descrição              : TP-Link USB
    GUID                   : 9999
    Estado                 : desconectado
";

    #[test]
    fn parses_netsh_in_english_and_portuguese() {
        let en = parse_wlan(EN);
        assert_eq!(en.len(), 1);
        let w = &en[0];
        assert_eq!(w.adapter.as_deref(), Some("Wi-Fi"));
        assert_eq!(w.description.as_deref(), Some("Intel(R) Wi-Fi 6 AX201 160MHz"));
        assert_eq!(w.ssid.as_deref(), Some("Casa 5G"));
        assert!(w.connected);
        assert_eq!((w.signal, w.rssi, w.channel), (Some(92), Some(-45), Some(36)));
        assert_eq!(w.band.as_deref(), Some("5 GHz"));
        assert_eq!(w.radio.as_deref(), Some("802.11ax"));
        assert_eq!((w.receive_mbps, w.transmit_mbps), (Some(1201.0), Some(960.5)));
        assert_eq!(wifi_json(w)["geracao"], "Wi-Fi 6");

        let pt = parse_wlan(PT);
        assert_eq!(pt.len(), 2);
        let w = &pt[0];
        assert_eq!(w.ssid.as_deref(), Some("Vivo-Fibra-2.4G"));
        assert_eq!(w.description.as_deref(), Some("Realtek RTL8821CE 802.11ac PCIe Adapter"));
        assert_eq!((w.signal, w.channel), (Some(35), Some(6)));
        assert_eq!(w.band.as_deref(), Some("2,4 GHz"));
        assert_eq!(w.radio.as_deref(), Some("802.11n"));
        assert_eq!((w.receive_mbps, w.transmit_mbps), (Some(72.2), Some(65.0)));
        assert_eq!(w.authentication.as_deref(), Some("WPA2-Personal"));
        assert_eq!(wifi_json(w)["sinal"], "fraco");
        assert!(!pt[1].connected && pt[1].ssid.is_none());

        // Acentos estragados pela página de código e sem a linha de faixa: o formato dos valores basta.
        let mangled = "    Nome : Wi-Fi\n    SSID : Rede\n    Tipo de r�dio : 802.11ac\n    Canal : 149\n    Taxa de recep��o (Mbps) : 433\n    Taxa de transmiss�o (Mbps) : 390\n    Sinal : 80%\n";
        let w = &parse_wlan(mangled)[0];
        assert_eq!((w.receive_mbps, w.transmit_mbps, w.signal), (Some(433.0), Some(390.0), Some(80)));
        assert_eq!(wifi_json(w)["faixa"], "5 GHz (ou 6 GHz)");
        assert_eq!(wifi_json(w)["geracao"], "Wi-Fi 5");
        assert!(parse_wlan("There is no wireless interface on the system.\n").is_empty());
    }
}
