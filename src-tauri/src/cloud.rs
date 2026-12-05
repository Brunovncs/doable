//! IA na nuvem: OpenRouter (login pelo navegador) e a chave de API da própria pessoa (OpenAI, Anthropic, Gemini).
//!
//! O laço do agente é o mesmo da IA local: o chat sai pela API compatível com OpenAI de cada provedor, com os mesmos
//! eventos e o mesmo resultado de `local_chat`, e o cancelamento passa por `local_cancel`. As chaves ficam no cofre do
//! sistema e só o Rust as lê: depois de colada, nenhuma volta para o webview (só os 4 últimos caracteres).

use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use base64::Engine;
use ring::rand::SecureRandom;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tauri::{State, ipc::Channel};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::Notify,
};

use crate::local::{Accumulator, ChatEvent, ChatOutcome, LocalAi, StreamEnd, pump};

const KEYRING_SERVICE: &str = crate::legacy::IDENTIFIER;
/// Identificam o OpenDoo no OpenRouter (página do app e ranking).
const APP_URL: &str = "https://github.com/Brunovncs/opendoo";
const APP_TITLE: &str = "OpenDoo";
const ANTHROPIC_VERSION: &str = "2023-06-01";
const GOOGLE_NATIVE: &str = "https://generativelanguage.googleapis.com/v1beta";
const OPENROUTER_API: &str = "https://openrouter.ai/api/v1";
/// Porta preferida para a volta do login; se estiver ocupada, qualquer outra serve (o OpenRouter aceita qualquer
/// porta em localhost).
const CALLBACK_PORT: u16 = 47615;
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(600);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Openrouter,
    Openai,
    Anthropic,
    Google,
}

impl Provider {
    fn id(self) -> &'static str {
        match self {
            Provider::Openrouter => "openrouter",
            Provider::Openai => "openai",
            Provider::Anthropic => "anthropic",
            Provider::Google => "google",
        }
    }

    fn name(self) -> &'static str {
        match self {
            Provider::Openrouter => "OpenRouter",
            Provider::Openai => "OpenAI",
            Provider::Anthropic => "Anthropic",
            Provider::Google => "Google Gemini",
        }
    }

    /// OpenAI e Anthropic são empresas (feminino); OpenRouter e Google Gemini, serviços (masculino).
    fn feminine(self) -> bool {
        matches!(self, Provider::Openai | Provider::Anthropic)
    }

    /// "pelo OpenRouter", "na OpenAI", "do Google Gemini"...
    fn with(self, masc: &str, fem: &str) -> String {
        format!("{} {}", if self.feminine() { fem } else { masc }, self.name())
    }

    fn chat_url(self) -> &'static str {
        match self {
            Provider::Openrouter => "https://openrouter.ai/api/v1/chat/completions",
            Provider::Openai => "https://api.openai.com/v1/chat/completions",
            Provider::Anthropic => "https://api.anthropic.com/v1/chat/completions",
            Provider::Google => "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        }
    }
}

pub struct CloudAi {
    /// Separado do cliente da IA local, que só fala com este computador e ignora proxy.
    http: reqwest::Client,
    /// Chaves já lidas do cofre nesta sessão, para não ir ao cofre a cada volta do agente.
    keys: Mutex<HashMap<Provider, String>>,
    /// Modelos (`provedor/modelo`) que recusaram o pedido completo e só aceitam o enxuto (ver `chat_body`).
    lenient: Mutex<HashSet<String>>,
    sign_in: Mutex<Option<Arc<Notify>>>,
}

impl CloudAi {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .user_agent(concat!("OpenDoo/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("cliente HTTP");
        Self { http, keys: Mutex::new(HashMap::new()), lenient: Mutex::new(HashSet::new()), sign_in: Mutex::new(None) }
    }

    fn cache(&self, provider: Provider, key: Option<&str>) {
        if let Ok(mut keys) = self.keys.lock() {
            match key {
                Some(k) => keys.insert(provider, k.to_owned()),
                None => keys.remove(&provider),
            };
        }
    }

    async fn key(&self, provider: Provider) -> Result<String, String> {
        if let Some(k) = self.keys.lock().ok().and_then(|m| m.get(&provider).cloned()) {
            return Ok(k);
        }
        let key = load_key(provider).await?.ok_or_else(|| no_key(provider))?;
        self.cache(provider, Some(&key));
        Ok(key)
    }
}

fn no_key(provider: Provider) -> String {
    if provider == Provider::Openrouter {
        tr!("Sign in to your OpenRouter account first.", "Entre na sua conta do OpenRouter primeiro.", "Inicia sesión en tu cuenta de OpenRouter primero.")
            .into()
    } else {
        let name = provider.name();
        tr!(
            format!("Connect your {name} key first."),
            format!("Conecte a sua chave {} primeiro.", provider.with("do", "da")),
            format!("Conecta tu clave de {name} primero.")
        )
    }
}

// ---------- Erros ----------

/// A mensagem que o provedor mandou no corpo do erro. O Gemini às vezes manda uma lista com um erro só.
fn error_detail(text: &str) -> String {
    let v = serde_json::from_str::<Value>(text).ok();
    let v = match v {
        Some(Value::Array(mut a)) if !a.is_empty() => Some(a.swap_remove(0)),
        other => other,
    };
    v.and_then(|v| {
        let e = v.get("error")?;
        e.get("message").and_then(Value::as_str).or_else(|| e.as_str()).map(str::to_owned)
    })
    .unwrap_or_else(|| text.chars().take(300).collect())
    .trim()
    .to_owned()
}

/// Traduz a resposta de erro do provedor numa mensagem para a pessoa. `model`: o modelo pedido, quando há um.
pub fn http_error(provider: Provider, status: u16, body: &str, model: Option<&str>) -> String {
    let detail = error_detail(body);
    let low = body.to_ascii_lowercase();
    let the = if provider.feminine() { "A" } else { "O" };
    let name = provider.name();

    if low.contains("flagged") || low.contains("moderation") {
        return tr!(
            format!("{name} refused the request through content moderation: {detail}"),
            format!("{the} {name} recusou o pedido pela moderação de conteúdo: {detail}"),
            format!("{name} rechazó la solicitud por la moderación de contenido: {detail}")
        );
    }
    // O Gemini responde 400 (e não 401) para chave inválida.
    if status == 401 || status == 403 || low.contains("api_key_invalid") || low.contains("api key not valid") || low.contains("api key expired") {
        return tr!(
            format!("The key was refused by {name}."),
            format!("A chave foi recusada {}.", provider.with("pelo", "pela")),
            format!("La clave fue rechazada por {name}.")
        );
    }
    // A OpenAI avisa a falta de saldo com 429 e a Anthropic com 400; o OpenRouter usa o 402.
    if status == 402 || low.contains("insufficient_quota") || low.contains("credit balance is too low") || low.contains("insufficient credits") {
        return tr!(
            format!("No credits on {name}. Add credits to your account and try again."),
            format!("Sem créditos {}. Adicione créditos na conta e tente de novo.", provider.with("no", "na")),
            format!("Sin créditos en {name}. Agrega créditos a la cuenta e inténtalo de nuevo.")
        );
    }
    if status == 429 {
        return tr!(
            format!("{name} usage limit reached; try again in a moment."),
            format!("Limite de uso {} atingido; tente em instantes.", provider.with("do", "da")),
            format!("Se alcanzó el límite de uso de {name}; inténtalo en unos instantes.")
        );
    }
    if status >= 500 {
        return tr!(
            format!("{name} is down or overloaded right now. Try again in a moment."),
            format!("{the} {name} está fora do ar ou sobrecarregado agora. Tente de novo em instantes."),
            format!("{name} está caído o sobrecargado ahora. Inténtalo de nuevo en unos instantes.")
        );
    }
    if let Some(model) = model {
        if low.contains("no endpoints found") && low.contains("tool") {
            return tr!(
                format!("The model {model} doesn't support tools on OpenRouter. Choose another model."),
                format!("O modelo {model} não aceita ferramentas no OpenRouter. Escolha outro modelo."),
                format!("El modelo {model} no admite herramientas en OpenRouter. Elige otro modelo.")
            );
        }
        let missing = ["not found", "does not exist", "not a valid model", "no endpoints found", "unknown model", "model_not_found"];
        if status == 404 || (low.contains("model") && missing.iter().any(|m| low.contains(m))) {
            return tr!(
                format!("The model {model} doesn't exist on {name}, or your account doesn't have access to it."),
                format!("O modelo {model} não existe {}, ou a sua conta não tem acesso a ele.", provider.with("no", "na")),
                format!("El modelo {model} no existe en {name}, o tu cuenta no tiene acceso a él.")
            );
        }
    }
    if status == 400 || status == 422 {
        return refused(provider, &detail);
    }
    tr!(
        format!("{name} error: {detail} ({status})"),
        format!("Erro {}: {detail} ({status})", provider.with("do", "da")),
        format!("Error de {name}: {detail} ({status})")
    )
}

/// A recusa genérica do pedido: a única que vale a segunda tentativa, enxuta (ver `open_stream`).
fn refused(provider: Provider, detail: &str) -> String {
    let name = provider.name();
    let the = if provider.feminine() { "A" } else { "O" };
    tr!(format!("{name} refused the request: {detail}"), format!("{the} {name} recusou o pedido: {detail}"), format!("{name} rechazó la solicitud: {detail}"))
}

fn net_error(provider: Provider, err: &reqwest::Error) -> String {
    let the = if provider.feminine() { "A" } else { "O" };
    let name = provider.name();
    if err.is_timeout() {
        tr!(
            format!("{name} took too long to respond. Try again."),
            format!("{the} {name} demorou demais para responder. Tente de novo."),
            format!("{name} tardó demasiado en responder. Inténtalo de nuevo.")
        )
    } else if err.is_connect() {
        tr!(
            format!("Couldn't reach {name}. Check your internet connection."),
            format!("Não consegui falar com {} {name}. Confira a internet.", the.to_lowercase()),
            format!("No pude comunicarme con {name}. Revisa la conexión a internet.")
        )
    } else {
        tr!(
            format!("Error talking to {name}: {err}"),
            format!("Erro ao falar com {} {name}: {err}", the.to_lowercase()),
            format!("Error al comunicarse con {name}: {err}")
        )
    }
}

// ---------- Pedidos autenticados ----------

fn openrouter_headers(rb: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
    rb.header("HTTP-Referer", APP_URL).header("X-OpenRouter-Title", APP_TITLE).header("X-Title", APP_TITLE)
}

/// Autenticação do chat compatível com OpenAI: `Authorization: Bearer` nos quatro.
fn bearer(rb: reqwest::RequestBuilder, provider: Provider, key: &str) -> reqwest::RequestBuilder {
    let rb = rb.bearer_auth(key);
    if provider == Provider::Openrouter { openrouter_headers(rb) } else { rb }
}

fn anthropic_native(rb: reqwest::RequestBuilder, key: &str) -> reqwest::RequestBuilder {
    rb.header("x-api-key", key).header("anthropic-version", ANTHROPIC_VERSION)
}

async fn get_json(provider: Provider, rb: reqwest::RequestBuilder) -> Result<Value, String> {
    let resp = rb.timeout(REQUEST_TIMEOUT).send().await.map_err(|e| net_error(provider, &e))?;
    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(http_error(provider, status.as_u16(), &text, None));
    }
    resp.json().await.map_err(|e| {
        let name = provider.name();
        tr!(
            format!("Invalid response from {name}: {e}"),
            format!("Resposta inválida {}: {e}", provider.with("do", "da")),
            format!("Respuesta no válida de {name}: {e}")
        )
    })
}

/// O pedido mais barato que exige a chave. A lista de modelos do OpenRouter é pública, então lá vale o `/key`.
fn validation_request(http: &reqwest::Client, provider: Provider, key: &str) -> reqwest::RequestBuilder {
    match provider {
        Provider::Openrouter => openrouter_headers(http.get(format!("{OPENROUTER_API}/key")).bearer_auth(key)),
        Provider::Openai => http.get("https://api.openai.com/v1/models").bearer_auth(key),
        Provider::Anthropic => anthropic_native(http.get("https://api.anthropic.com/v1/models?limit=1"), key),
        Provider::Google => http.get(format!("{GOOGLE_NATIVE}/models?pageSize=1")).header("x-goog-api-key", key),
    }
}

// ---------- Cofre de chaves ----------

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KeyInfo {
    pub provider: Provider,
    pub last4: String,
}

fn key_info(provider: Provider, key: &str) -> KeyInfo {
    let chars: Vec<char> = key.chars().collect();
    KeyInfo { provider, last4: chars[chars.len().saturating_sub(4)..].iter().collect() }
}

fn keyring_error(e: keyring::v1::Error) -> String {
    tr!(
        format!("Couldn't use the system's password store: {e}"),
        format!("Não consegui usar o cofre de senhas do sistema: {e}"),
        format!("No pude usar el almacén de contraseñas del sistema: {e}")
    )
}

/// O cofre do sistema é síncrono (no Windows, o Gerenciador de Credenciais); roda fora das threads do runtime.
async fn with_entry<T: Send + 'static>(
    provider: Provider,
    f: impl FnOnce(keyring::v1::Entry) -> Result<T, keyring::v1::Error> + Send + 'static,
) -> Result<T, keyring::v1::Error> {
    tauri::async_runtime::spawn_blocking(move || f(keyring::v1::Entry::new(KEYRING_SERVICE, provider.id())?))
        .await
        .map_err(|e| keyring::v1::Error::PlatformFailure(Box::new(e)))?
}

async fn load_key(provider: Provider) -> Result<Option<String>, String> {
    match with_entry(provider, |e| e.get_password()).await {
        Ok(k) => Ok(Some(k)),
        Err(keyring::v1::Error::NoEntry) => adopt_legacy_key(provider).await.map_err(keyring_error),
        Err(e) => Err(keyring_error(e)),
    }
}

/// A chave guardada quando o app se chamava Doable (legacy.rs): passa para o nome novo e sai do antigo.
async fn adopt_legacy_key(provider: Provider) -> Result<Option<String>, keyring::v1::Error> {
    tauri::async_runtime::spawn_blocking(move || {
        let old = keyring::v1::Entry::new(crate::legacy::OLD_IDENTIFIER, provider.id())?;
        let key = match old.get_password() {
            Ok(k) => k,
            Err(keyring::v1::Error::NoEntry) => return Ok(None),
            Err(e) => return Err(e),
        };
        keyring::v1::Entry::new(KEYRING_SERVICE, provider.id())?.set_password(&key)?;
        let _ = old.delete_credential();
        Ok(Some(key))
    })
    .await
    .map_err(|e| keyring::v1::Error::PlatformFailure(Box::new(e)))?
}

async fn store_key(cloud: &CloudAi, provider: Provider, key: &str) -> Result<KeyInfo, String> {
    let owned = key.to_owned();
    with_entry(provider, move |e| e.set_password(&owned)).await.map_err(keyring_error)?;
    cloud.cache(provider, Some(key));
    Ok(key_info(provider, key))
}

fn clean_key(key: &str) -> Result<&str, String> {
    let key = key.trim();
    if key.is_empty() {
        return Err(tr!("Paste the API key.", "Cole a chave de API.", "Pega la clave de API.").into());
    }
    // Vai num cabeçalho HTTP: só ASCII visível, sem espaços no meio.
    if !key.chars().all(|c| c.is_ascii_graphic()) {
        return Err(tr!(
            "The key has characters that aren't part of an API key. Copy it again.",
            "A chave tem caracteres que não fazem parte de uma chave de API. Copie de novo.",
            "La clave tiene caracteres que no forman parte de una clave de API. Cópiala de nuevo."
        )
        .into());
    }
    Ok(key)
}

#[tauri::command]
pub async fn cloud_key_save(cloud: State<'_, CloudAi>, provider: Provider, key: String) -> Result<KeyInfo, String> {
    let key = clean_key(&key)?;
    get_json(provider, validation_request(&cloud.http, provider, key)).await?;
    store_key(&cloud, provider, key).await
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SavedKey {
    pub saved: bool,
    pub last4: Option<String>,
}

#[tauri::command]
pub async fn cloud_key_info(cloud: State<'_, CloudAi>, provider: Provider) -> Result<SavedKey, String> {
    let key = load_key(provider).await?;
    cloud.cache(provider, key.as_deref());
    Ok(SavedKey { saved: key.is_some(), last4: key.map(|k| key_info(provider, &k).last4) })
}

#[tauri::command]
pub async fn cloud_key_delete(cloud: State<'_, CloudAi>, provider: Provider) -> Result<(), String> {
    cloud.cache(provider, None);
    // Uma chave do Doable que nunca foi lida voltaria na próxima leitura.
    let _ =
        tauri::async_runtime::spawn_blocking(move || keyring::v1::Entry::new(crate::legacy::OLD_IDENTIFIER, provider.id()).and_then(|e| e.delete_credential()))
            .await;
    match with_entry(provider, |e| e.delete_credential()).await {
        Ok(()) | Err(keyring::v1::Error::NoEntry) => Ok(()),
        Err(e) => Err(keyring_error(e)),
    }
}

// ---------- Login no OpenRouter (OAuth PKCE) ----------

fn b64url(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn pkce_challenge(verifier: &str) -> String {
    b64url(&Sha256::digest(verifier.as_bytes()))
}

fn random_token(len: usize) -> Result<String, String> {
    let mut bytes = vec![0u8; len];
    ring::rand::SystemRandom::new().fill(&mut bytes).map_err(|_| {
        tr!("The system didn't provide random numbers.", "O sistema não forneceu números aleatórios.", "El sistema no proporcionó números aleatorios.")
            .to_owned()
    })?;
    Ok(b64url(&bytes))
}

fn authorize_url(callback: &str, challenge: &str, state: &str) -> String {
    let mut url = url::Url::parse("https://openrouter.ai/auth").expect("endereço fixo");
    url.query_pairs_mut()
        .append_pair("callback_url", callback)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state);
    url.into()
}

#[derive(Debug, PartialEq)]
enum Callback {
    Code(String),
    /// A pessoa recusou no navegador.
    Denied,
    /// Chegou na volta sem `code` (ou com o `state` de outro login): responde e continua esperando.
    Invalid,
    NotFound,
}

/// Interpreta o alvo da linha de pedido (`/callback?code=...&state=...`).
fn parse_callback(target: &str, expected_state: &str) -> Callback {
    let Ok(url) = url::Url::parse(&format!("http://localhost{target}")) else { return Callback::Invalid };
    if url.path() != "/callback" {
        return Callback::NotFound;
    }
    let pairs: HashMap<String, String> = url.query_pairs().into_owned().collect();
    match (pairs.get("code").filter(|c| !c.is_empty()), pairs.get("state")) {
        (Some(code), Some(state)) if state == expected_state => Callback::Code(code.clone()),
        (Some(_), _) => Callback::Invalid,
        (None, _) if pairs.contains_key("error") => Callback::Denied,
        (None, _) => Callback::Invalid,
    }
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn page(title: &str, text: &str) -> String {
    format!(
        "<!doctype html><html lang=\"{}\"><head><meta charset=\"utf-8\"><title>OpenDoo</title>\
         <style>body{{font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#f6f6f4;color:#1d1d1b}}\
         main{{text-align:center;max-width:28rem;padding:2rem}}h1{{font-size:1.4rem}}p{{color:#555}}</style></head>\
         <body><main><h1>{}</h1><p>{}</p></main></body></html>",
        crate::i18n::code(),
        escape_html(title),
        escape_html(text)
    )
}

async fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes()).await;
    let _ = stream.write_all(body.as_bytes()).await;
    let _ = stream.shutdown().await;
}

/// Lê o cabeçalho do pedido do navegador e devolve o alvo da primeira linha. Quem não manda nada em 5 s fica de fora.
async fn read_target(stream: &mut TcpStream) -> Option<String> {
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    let read = async {
        while !buf.windows(4).any(|w| w == b"\r\n\r\n") && buf.len() < 16 * 1024 {
            let n = stream.read(&mut chunk).await.ok()?;
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&chunk[..n]);
        }
        Some(())
    };
    tokio::time::timeout(Duration::from_secs(5), read).await.ok()??;
    let head = String::from_utf8_lossy(&buf);
    let mut parts = head.lines().next()?.split_whitespace();
    (parts.next()? == "GET").then_some(())?;
    parts.next().map(str::to_owned)
}

async fn accept(v4: &TcpListener, v6: Option<&TcpListener>) -> std::io::Result<TcpStream> {
    match v6 {
        Some(v6) => tokio::select! {
            r = v4.accept() => r.map(|(s, _)| s),
            r = v6.accept() => r.map(|(s, _)| s),
        },
        None => v4.accept().await.map(|(s, _)| s),
    }
}

async fn exchange_code(cloud: &CloudAi, code: &str, verifier: &str) -> Result<String, String> {
    let resp = openrouter_headers(cloud.http.post(format!("{OPENROUTER_API}/auth/keys")))
        .json(&json!({ "code": code, "code_verifier": verifier, "code_challenge_method": "S256" }))
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .map_err(|e| net_error(Provider::Openrouter, &e))?;
    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(match status.as_u16() {
            // Código vencido (10 min), verificador errado ou a sessão do OpenRouter caiu no meio.
            403 => tr!(
                "OpenRouter didn't accept the authorization. Try signing in again.",
                "O OpenRouter não aceitou a autorização. Tente entrar de novo.",
                "OpenRouter no aceptó la autorización. Intenta iniciar sesión de nuevo."
            )
            .into(),
            s => http_error(Provider::Openrouter, s, &text, None),
        });
    }
    let v: Value = resp.json().await.map_err(|e| {
        tr!(
            format!("Invalid response from OpenRouter: {e}"),
            format!("Resposta inválida do OpenRouter: {e}"),
            format!("Respuesta no válida de OpenRouter: {e}")
        )
    })?;
    v.get("key")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| tr!("OpenRouter didn't return the key.", "O OpenRouter não devolveu a chave.", "OpenRouter no devolvió la clave.").into())
}

#[derive(Debug, Serialize, Clone)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum SignInEvent {
    /// O endereço de autorização, para o botão "Abrir de novo".
    Url { url: String },
    /// O navegador voltou com a autorização; falta trocar pela chave.
    Exchanging,
}

#[tauri::command]
pub async fn openrouter_sign_in(cloud: State<'_, CloudAi>, on_event: Channel<SignInEvent>) -> Result<KeyInfo, String> {
    let cancel = Arc::new(Notify::new());
    // Um login por vez: começar outro cancela o anterior.
    if let Some(old) = cloud.sign_in.lock().ok().and_then(|mut s| s.replace(cancel.clone())) {
        old.notify_one();
    }
    let result = sign_in_flow(&cloud, &on_event, &cancel).await;
    if let Ok(mut s) = cloud.sign_in.lock()
        && s.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel))
    {
        *s = None;
    }
    let key = result?;
    store_key(&cloud, Provider::Openrouter, &key).await
}

async fn sign_in_flow(cloud: &CloudAi, on_event: &Channel<SignInEvent>, cancel: &Notify) -> Result<String, String> {
    let emit = |e: SignInEvent| {
        let _ = on_event.send(e);
    };
    let v4 = match TcpListener::bind(("127.0.0.1", CALLBACK_PORT)).await {
        Ok(l) => l,
        Err(_) => TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| {
            tr!(
                format!("Couldn't wait for the sign-in to come back: {e}"),
                format!("Não consegui esperar a volta do login: {e}"),
                format!("No pude esperar la respuesta del inicio de sesión: {e}")
            )
        })?,
    };
    let port = v4.local_addr().map_err(|e| e.to_string())?.port();
    // O navegador pode resolver `localhost` para o IPv6 primeiro.
    let v6 = TcpListener::bind(("::1", port)).await.ok();

    let verifier = random_token(32)?;
    let state = random_token(16)?;
    let url = authorize_url(&format!("http://localhost:{port}/callback"), &pkce_challenge(&verifier), &state);
    emit(SignInEvent::Url { url: url.clone() });
    crate::agents::open_link(url).await?;

    let wait = async {
        loop {
            let mut stream = accept(&v4, v6.as_ref()).await.map_err(|e| {
                tr!(
                    format!("The sign-in response failed: {e}"),
                    format!("A volta do login falhou: {e}"),
                    format!("La respuesta del inicio de sesión falló: {e}")
                )
            })?;
            let Some(target) = read_target(&mut stream).await else { continue };
            match parse_callback(&target, &state) {
                Callback::Code(code) => {
                    emit(SignInEvent::Exchanging);
                    let key = exchange_code(cloud, &code, &verifier).await;
                    let body = match &key {
                        Ok(_) => page(
                            tr!("Done, you can go back to OpenDoo.", "Pronto, pode voltar ao OpenDoo.", "Listo, puedes volver a OpenDoo."),
                            tr!(
                                "Your OpenRouter account is connected. You can close this tab now.",
                                "A sua conta do OpenRouter está conectada. Esta aba já pode ser fechada.",
                                "Tu cuenta de OpenRouter está conectada. Ya puedes cerrar esta pestaña."
                            ),
                        ),
                        Err(e) => page(tr!("That didn't work.", "Não deu certo.", "No funcionó."), e),
                    };
                    respond(&mut stream, "200 OK", &body).await;
                    return key;
                }
                Callback::Denied => {
                    let body = page(
                        tr!("Sign-in canceled.", "Login cancelado.", "Inicio de sesión cancelado."),
                        tr!("Go back to OpenDoo to try again.", "Volte ao OpenDoo para tentar de novo.", "Vuelve a OpenDoo para intentarlo de nuevo."),
                    );
                    respond(&mut stream, "200 OK", &body).await;
                    return Err(tr!(
                        "Access wasn't authorized on OpenRouter.",
                        "O acesso não foi autorizado no OpenRouter.",
                        "El acceso no fue autorizado en OpenRouter."
                    )
                    .into());
                }
                Callback::Invalid => {
                    let body = page(
                        tr!("Incomplete address.", "Endereço incompleto.", "Dirección incompleta."),
                        tr!(
                            "Go back to OpenDoo and use \"Open again\".",
                            "Volte ao OpenDoo e use \"Abrir de novo\".",
                            "Vuelve a OpenDoo y usa \"Abrir de nuevo\"."
                        ),
                    );
                    respond(&mut stream, "400 Bad Request", &body).await
                }
                Callback::NotFound => respond(&mut stream, "404 Not Found", &page(tr!("Nothing here.", "Nada aqui.", "Nada aquí."), "")).await,
            }
        }
    };
    tokio::select! {
        r = tokio::time::timeout(SIGN_IN_TIMEOUT, wait) => r.unwrap_or_else(|_| {
            Err(tr!(
                "Sign-in took longer than 10 minutes and was canceled.",
                "O login passou de 10 minutos e foi cancelado.",
                "El inicio de sesión pasó de 10 minutos y se canceló."
            )
            .into())
        }),
        _ = cancel.notified() => Err("cancelado".into()),
    }
}

#[tauri::command]
pub fn openrouter_sign_in_cancel(cloud: State<'_, CloudAi>) {
    if let Some(c) = cloud.sign_in.lock().ok().and_then(|s| s.clone()) {
        c.notify_one();
    }
}

// ---------- Créditos do OpenRouter ----------

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Credits {
    /// Total comprado na conta (`account`) ou limite da chave (`key`; `None` = chave sem limite).
    pub total: Option<f64>,
    pub used: f64,
    pub remaining: Option<f64>,
    /// `account`: saldo da conta. `key`: só o que esta chave gastou, quando o OpenRouter não mostra a conta para ela.
    pub scope: &'static str,
}

fn parse_account_credits(v: &Value) -> Option<Credits> {
    let d = v.get("data")?;
    let total = d.get("total_credits")?.as_f64()?;
    let used = d.get("total_usage")?.as_f64()?;
    Some(Credits { total: Some(total), used, remaining: Some(total - used), scope: "account" })
}

fn parse_key_credits(v: &Value) -> Option<Credits> {
    let d = v.get("data")?;
    Some(Credits {
        total: d.get("limit").and_then(Value::as_f64),
        used: d.get("usage")?.as_f64()?,
        remaining: d.get("limit_remaining").and_then(Value::as_f64),
        scope: "key",
    })
}

#[tauri::command]
pub async fn openrouter_credits(cloud: State<'_, CloudAi>) -> Result<Credits, String> {
    let p = Provider::Openrouter;
    let key = cloud.key(p).await?;
    let resp = openrouter_headers(cloud.http.get(format!("{OPENROUTER_API}/credits")).bearer_auth(&key))
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .map_err(|e| net_error(p, &e))?;
    match resp.status().as_u16() {
        200 => {
            let v: Value = resp.json().await.map_err(|e| e.to_string())?;
            parse_account_credits(&v).ok_or_else(no_credits_info)
        }
        // O saldo da conta pode exigir uma chave de gestão; aí fica o gasto e o limite desta chave.
        403 => {
            let v = get_json(p, openrouter_headers(cloud.http.get(format!("{OPENROUTER_API}/key")).bearer_auth(&key))).await?;
            parse_key_credits(&v).ok_or_else(no_credits_info)
        }
        s => Err(http_error(p, s, &resp.text().await.unwrap_or_default(), None)),
    }
}

fn no_credits_info() -> String {
    tr!("OpenRouter didn't report the credits.", "O OpenRouter não informou os créditos.", "OpenRouter no informó los créditos.").into()
}

// ---------- Modelos ----------

#[derive(Debug, Serialize, Clone, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct CloudModel {
    pub id: String,
    pub name: String,
    pub context_length: Option<u64>,
    pub tools: bool,
    /// Dólares por milhão de tokens de entrada.
    pub price_in: Option<f64>,
    /// Dólares por milhão de tokens de saída.
    pub price_out: Option<f64>,
}

fn s(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::to_owned)
}

/// Preço do OpenRouter (dólares por token, em texto) em dólares por milhão. Negativo quer dizer "varia" (roteadores).
pub fn per_million(v: Option<&Value>) -> Option<f64> {
    let per_token = match v? {
        Value::String(t) => t.trim().parse::<f64>().ok()?,
        Value::Number(n) => n.as_f64()?,
        _ => return None,
    };
    (per_token >= 0.0).then(|| (per_token * 1e12).round() / 1e6)
}

pub fn parse_openrouter_models(v: &Value) -> Vec<CloudModel> {
    let Some(list) = v.get("data").and_then(Value::as_array) else { return vec![] };
    list.iter()
        .filter(|m| m.pointer("/architecture/output_modalities").and_then(Value::as_array).is_none_or(|o| o.iter().any(|x| x == "text")))
        .filter_map(|m| {
            let id = s(m, "id")?;
            Some(CloudModel {
                name: s(m, "name").unwrap_or_else(|| id.clone()),
                context_length: m.get("context_length").and_then(Value::as_u64),
                tools: m.get("supported_parameters").and_then(Value::as_array).is_some_and(|p| p.iter().any(|x| x == "tools")),
                price_in: per_million(m.pointer("/pricing/prompt")),
                price_out: per_million(m.pointer("/pricing/completion")),
                id,
            })
        })
        .collect()
}

/// Da lista da OpenAI, só os modelos de chat que funcionam em `/chat/completions`.
pub fn openai_chat_model(id: &str) -> bool {
    let chat = id.starts_with("gpt-") || id.starts_with("chatgpt-") || (id.starts_with('o') && id[1..].starts_with(|c: char| c.is_ascii_digit()));
    // Os `-pro`, os `codex` e o `computer-use` só existem na API Responses.
    let other = [
        "embedding",
        "audio",
        "realtime",
        "tts",
        "whisper",
        "dall-e",
        "moderation",
        "transcribe",
        "image",
        "search",
        "instruct",
        "codex",
        "-pro",
        "computer-use",
        "deep-research",
        "sora",
    ];
    chat && !other.iter().any(|o| id.contains(o))
}

pub fn parse_openai_models(v: &Value) -> Vec<CloudModel> {
    let mut list: Vec<(i64, CloudModel)> = v
        .get("data")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|m| {
                    let id = s(m, "id").filter(|id| openai_chat_model(id))?;
                    let created = m.get("created").and_then(Value::as_i64).unwrap_or(0);
                    Some((created, CloudModel { name: id.clone(), id, tools: true, ..Default::default() }))
                })
                .collect()
        })
        .unwrap_or_default();
    list.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.id.cmp(&b.1.id)));
    list.into_iter().map(|(_, m)| m).collect()
}

pub fn parse_anthropic_models(v: &Value) -> Vec<CloudModel> {
    v.get("data")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|m| {
                    let id = s(m, "id")?;
                    Some(CloudModel {
                        name: s(m, "display_name").unwrap_or_else(|| id.clone()),
                        context_length: m.get("max_input_tokens").and_then(Value::as_u64),
                        tools: true,
                        id,
                        ..Default::default()
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Lista nativa do Gemini (`/v1beta/models`), que traz nome e contexto; o id vai sem o prefixo `models/`, como a
/// API compatível com OpenAI espera.
pub fn parse_google_models(v: &Value) -> Vec<CloudModel> {
    let skip = ["embedding", "image", "tts", "audio", "live", "robotics", "computer-use", "aqa", "veo", "imagen"];
    v.get("models")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter(|m| m.get("supportedGenerationMethods").and_then(Value::as_array).is_some_and(|g| g.iter().any(|x| x == "generateContent")))
                .filter_map(|m| {
                    let id = s(m, "name")?.trim_start_matches("models/").to_owned();
                    (id.starts_with("gemini") && !skip.iter().any(|k| id.contains(k))).then(|| CloudModel {
                        name: s(m, "displayName").unwrap_or_else(|| id.clone()),
                        context_length: m.get("inputTokenLimit").and_then(Value::as_u64),
                        tools: true,
                        id,
                        ..Default::default()
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

#[tauri::command]
pub async fn cloud_models(cloud: State<'_, CloudAi>, provider: Provider) -> Result<Vec<CloudModel>, String> {
    let http = &cloud.http;
    match provider {
        // Pública: dá para escolher o modelo antes de entrar.
        Provider::Openrouter => Ok(parse_openrouter_models(&get_json(provider, openrouter_headers(http.get(format!("{OPENROUTER_API}/models")))).await?)),
        Provider::Openai => {
            let key = cloud.key(provider).await?;
            Ok(parse_openai_models(&get_json(provider, http.get("https://api.openai.com/v1/models").bearer_auth(&key)).await?))
        }
        Provider::Anthropic => {
            let key = cloud.key(provider).await?;
            Ok(parse_anthropic_models(&get_json(provider, anthropic_native(http.get("https://api.anthropic.com/v1/models?limit=1000"), &key)).await?))
        }
        Provider::Google => {
            let key = cloud.key(provider).await?;
            let mut out = vec![];
            let mut page_token: Option<String> = None;
            for _ in 0..10 {
                let mut url = url::Url::parse(&format!("{GOOGLE_NATIVE}/models")).expect("endereço fixo");
                url.query_pairs_mut().append_pair("pageSize", "1000");
                if let Some(t) = &page_token {
                    url.query_pairs_mut().append_pair("pageToken", t);
                }
                let v = get_json(provider, http.get(url).header("x-goog-api-key", &key)).await?;
                out.extend(parse_google_models(&v));
                page_token = s(&v, "nextPageToken").filter(|t| !t.is_empty());
                if page_token.is_none() {
                    break;
                }
            }
            Ok(out)
        }
    }
}

// ---------- Chat com streaming ----------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudChatRequest {
    pub run_id: String,
    pub provider: Provider,
    pub model: String,
    pub messages: Vec<Value>,
    #[serde(default)]
    pub tools: Vec<Value>,
    pub temperature: Option<f64>,
    pub max_tokens: Option<u32>,
    /// `"none"`, `"auto"` ou `"required"`.
    #[serde(default)]
    pub tool_choice: Option<String>,
}

/// O corpo do chat para cada provedor. `lenient` é a segunda tentativa depois de um 400: sem `stream_options`, sem
/// `temperature` e sem forçar ferramenta (`required` vira `auto`), que são o que os provedores costumam recusar.
pub fn chat_body(req: &CloudChatRequest, lenient: bool) -> Value {
    let p = req.provider;
    let mut body = json!({ "model": req.model, "messages": req.messages, "stream": true });
    match p {
        // O OpenRouter sempre manda o uso (com `cost`); `usage.include` é o pedido antigo, inofensivo.
        Provider::Openrouter => body["usage"] = json!({ "include": true }),
        _ if !lenient => body["stream_options"] = json!({ "include_usage": true }),
        _ => {}
    }
    if !req.tools.is_empty() {
        body["tools"] = json!(req.tools);
        if let Some(choice) = req.tool_choice.as_deref().filter(|c| matches!(*c, "none" | "auto" | "required")) {
            body["tool_choice"] = json!(if lenient && choice == "required" { "auto" } else { choice });
        }
    }
    // Os Claude a partir do 4.7 recusam temperatura abaixo de 1 pela API compatível; o padrão deles já serve.
    if let Some(t) = req.temperature.filter(|_| !lenient && p != Provider::Anthropic) {
        body["temperature"] = json!(t);
    }
    if let Some(m) = req.max_tokens {
        // Os modelos de raciocínio da OpenAI só aceitam `max_completion_tokens`; os outros aceitam os dois.
        body[if p == Provider::Openai { "max_completion_tokens" } else { "max_tokens" }] = json!(m);
    }
    body
}

/// Abre a conexão com o provedor. `None`: a execução foi cancelada antes de a resposta começar.
async fn open_stream(cloud: &CloudAi, req: &CloudChatRequest, key: &str, cancel: &Notify) -> Result<Option<reqwest::Response>, String> {
    let p = req.provider;
    let remembered = format!("{}/{}", p.id(), req.model);
    let known = cloud.lenient.lock().is_ok_and(|s| s.contains(&remembered));
    let attempts: &[bool] = if known { &[true] } else { &[false, true] };
    let mut last_error = String::new();
    for &lenient in attempts {
        let send = bearer(cloud.http.post(p.chat_url()), p, key).json(&chat_body(req, lenient)).send();
        let resp = tokio::select! {
            _ = cancel.notified() => return Ok(None),
            resp = send => resp.map_err(|e| net_error(p, &e))?,
        };
        let status = resp.status();
        if status.is_success() {
            if lenient
                && !known
                && let Ok(mut s) = cloud.lenient.lock()
            {
                s.insert(remembered);
            }
            return Ok(Some(resp));
        }
        let text = resp.text().await.unwrap_or_default();
        last_error = http_error(p, status.as_u16(), &text, Some(&req.model));
        // Só um 400 genérico vale a segunda tentativa; chave, saldo e modelo inexistente não mudam com ela.
        if status != reqwest::StatusCode::BAD_REQUEST || last_error != refused(p, &error_detail(&text)) {
            break;
        }
    }
    Err(last_error)
}

#[tauri::command]
pub async fn cloud_chat(
    ai: State<'_, LocalAi>,
    cloud: State<'_, CloudAi>,
    request: CloudChatRequest,
    on_event: Channel<ChatEvent>,
) -> Result<ChatOutcome, String> {
    if request.model.trim().is_empty() {
        return Err(tr!("Choose a model.", "Escolha um modelo.", "Elige un modelo.").into());
    }
    let (_guard, cancel) = ai.track(&request.run_id);
    let started = Instant::now();
    let elapsed_ms = || started.elapsed().as_millis() as u64;
    let key = cloud.key(request.provider).await?;

    let Some(resp) = open_stream(&cloud, &request, &key, &cancel).await? else {
        return Ok(ChatOutcome { cancelled: true, elapsed_ms: elapsed_ms(), ..Default::default() });
    };
    let mut acc = Accumulator::default();
    let (end, ttft) = pump(resp, &cancel, &on_event, &mut acc, started).await?;

    let mut out = acc.finish();
    out.ttft_ms = ttft;
    out.cancelled = end == StreamEnd::Cancelled;
    out.elapsed_ms = elapsed_ms();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(provider: Provider) -> CloudChatRequest {
        CloudChatRequest {
            run_id: "r".into(),
            provider,
            model: "m".into(),
            messages: vec![json!({ "role": "user", "content": "oi" })],
            tools: vec![json!({ "type": "function", "function": { "name": "f", "parameters": {} } })],
            temperature: Some(0.3),
            max_tokens: Some(1000),
            tool_choice: Some("required".into()),
        }
    }

    #[test]
    fn body_per_provider() {
        let openai = chat_body(&req(Provider::Openai), false);
        assert_eq!(openai["stream_options"], json!({ "include_usage": true }));
        assert_eq!(openai["max_completion_tokens"], json!(1000));
        assert!(openai.get("max_tokens").is_none());
        assert_eq!(openai["temperature"], json!(0.3));
        assert_eq!(openai["tool_choice"], json!("required"));
        assert!(openai.get("reasoning_effort").is_none());

        let anthropic = chat_body(&req(Provider::Anthropic), false);
        assert!(anthropic.get("temperature").is_none());
        assert_eq!(anthropic["max_tokens"], json!(1000));

        let router = chat_body(&req(Provider::Openrouter), false);
        assert_eq!(router["usage"], json!({ "include": true }));
        assert!(router.get("stream_options").is_none());

        let google = chat_body(&req(Provider::Google), false);
        assert_eq!(google["stream_options"], json!({ "include_usage": true }));
        assert_eq!(google["max_tokens"], json!(1000));
    }

    #[test]
    fn lenient_body_drops_what_providers_refuse() {
        let b = chat_body(&req(Provider::Google), true);
        assert!(b.get("stream_options").is_none());
        assert!(b.get("temperature").is_none());
        assert_eq!(b["tool_choice"], json!("auto"));
        let mut r = req(Provider::Openai);
        r.tool_choice = Some("none".into());
        assert_eq!(chat_body(&r, true)["tool_choice"], json!("none"));
        r.tools.clear();
        assert!(chat_body(&r, false).get("tool_choice").is_none());
    }

    #[test]
    fn pkce_matches_rfc_7636() {
        assert_eq!(pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let v = random_token(32).unwrap();
        assert_eq!(v.len(), 43);
        assert_ne!(v, random_token(32).unwrap());
    }

    #[test]
    fn authorize_url_carries_pkce() {
        let u = url::Url::parse(&authorize_url("http://localhost:47615/callback", "abc", "st")).unwrap();
        let q: HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(u.as_str().split('?').next(), Some("https://openrouter.ai/auth"));
        assert_eq!(q["callback_url"], "http://localhost:47615/callback");
        assert_eq!(q["code_challenge"], "abc");
        assert_eq!(q["code_challenge_method"], "S256");
        assert_eq!(q["state"], "st");
    }

    #[test]
    fn callback_requires_code_and_state() {
        assert_eq!(parse_callback("/callback?code=xyz&state=s1", "s1"), Callback::Code("xyz".into()));
        assert_eq!(parse_callback("/callback?code=xyz&state=other", "s1"), Callback::Invalid);
        assert_eq!(parse_callback("/callback?code=xyz", "s1"), Callback::Invalid);
        assert_eq!(parse_callback("/callback?code=&state=s1", "s1"), Callback::Invalid);
        assert_eq!(parse_callback("/callback", "s1"), Callback::Invalid);
        assert_eq!(parse_callback("/callback?error=access_denied", "s1"), Callback::Denied);
        assert_eq!(parse_callback("/favicon.ico", "s1"), Callback::NotFound);
    }

    #[test]
    fn error_mapping() {
        let e = |p, s, b: &str| http_error(p, s, b, Some("x/y"));
        assert_eq!(e(Provider::Openrouter, 401, r#"{"error":{"message":"No auth"}}"#), "The key was refused by OpenRouter.");
        assert_eq!(e(Provider::Openai, 401, "{}"), "The key was refused by OpenAI.");
        assert_eq!(
            e(Provider::Google, 400, r#"[{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT"}}]"#),
            "The key was refused by Google Gemini."
        );
        assert!(e(Provider::Openrouter, 402, "{}").starts_with("No credits on OpenRouter"));
        assert!(e(Provider::Openai, 429, r#"{"error":{"code":"insufficient_quota"}}"#).starts_with("No credits on OpenAI"));
        assert!(e(Provider::Anthropic, 400, r#"{"error":{"message":"Your credit balance is too low"}}"#).starts_with("No credits on Anthropic"));
        assert_eq!(e(Provider::Anthropic, 429, "{}"), "Anthropic usage limit reached; try again in a moment.");
        assert!(e(Provider::Anthropic, 529, "{}").contains("is down"));
        assert!(e(Provider::Openai, 404, r#"{"error":{"message":"The model `x` does not exist"}}"#).starts_with("The model x/y doesn't exist on OpenAI"));
        assert!(
            e(Provider::Openrouter, 400, r#"{"error":{"message":"x/y is not a valid model ID"}}"#).starts_with("The model x/y doesn't exist on OpenRouter")
        );
        assert!(e(Provider::Openrouter, 404, r#"{"error":{"message":"No endpoints found that support tool use."}}"#).contains("doesn't support tools"));
        assert!(e(Provider::Openrouter, 403, r#"{"error":{"message":"Input was flagged"}}"#).contains("content moderation"));
        assert_eq!(
            e(Provider::Openai, 400, r#"{"error":{"message":"Unsupported parameter: 'temperature'"}}"#),
            "OpenAI refused the request: Unsupported parameter: 'temperature'"
        );
    }

    #[test]
    fn prices_per_million() {
        assert_eq!(per_million(Some(&json!("0.000003"))), Some(3.0));
        assert_eq!(per_million(Some(&json!("0.00000015"))), Some(0.15));
        assert_eq!(per_million(Some(&json!("0"))), Some(0.0));
        assert_eq!(per_million(Some(&json!("-1"))), None);
        assert_eq!(per_million(Some(&json!("abc"))), None);
        assert_eq!(per_million(None), None);
    }

    #[test]
    fn parses_openrouter_models() {
        let v = json!({ "data": [
            { "id": "anthropic/claude-x", "name": "Claude X", "context_length": 200000,
              "pricing": { "prompt": "0.000003", "completion": "0.000015" },
              "supported_parameters": ["tools", "temperature"], "architecture": { "output_modalities": ["text"] } },
            { "id": "img/gen", "name": "Img", "architecture": { "output_modalities": ["image"] } },
            { "id": "openrouter/auto", "pricing": { "prompt": "-1", "completion": "-1" } }
        ]});
        let m = parse_openrouter_models(&v);
        assert_eq!(m.len(), 2);
        assert_eq!(
            m[0],
            CloudModel {
                id: "anthropic/claude-x".into(),
                name: "Claude X".into(),
                context_length: Some(200000),
                tools: true,
                price_in: Some(3.0),
                price_out: Some(15.0)
            }
        );
        assert_eq!((m[1].name.as_str(), m[1].tools, m[1].price_in), ("openrouter/auto", false, None));
    }

    #[test]
    fn filters_provider_model_lists() {
        for id in ["gpt-4.1", "gpt-5-mini", "o3", "o4-mini", "chatgpt-4o-latest"] {
            assert!(openai_chat_model(id), "{id}");
        }
        for id in [
            "text-embedding-3-large",
            "gpt-4o-audio-preview",
            "gpt-image-1",
            "whisper-1",
            "dall-e-3",
            "tts-1",
            "omni-moderation-latest",
            "o1-pro",
            "gpt-5-codex",
            "gpt-4o-realtime-preview",
            "gpt-4o-mini-transcribe",
            "davinci-002",
        ] {
            assert!(!openai_chat_model(id), "{id}");
        }
        let g = json!({ "models": [
            { "name": "models/gemini-2.5-flash", "displayName": "Gemini 2.5 Flash", "inputTokenLimit": 1048576, "supportedGenerationMethods": ["generateContent", "countTokens"] },
            { "name": "models/gemini-embedding-001", "supportedGenerationMethods": ["embedContent"] },
            { "name": "models/gemini-2.5-flash-image", "supportedGenerationMethods": ["generateContent"] }
        ]});
        let m = parse_google_models(&g);
        assert_eq!(m.len(), 1);
        assert_eq!((m[0].id.as_str(), m[0].context_length), ("gemini-2.5-flash", Some(1048576)));
        let a = parse_anthropic_models(&json!({ "data": [{ "id": "claude-x", "display_name": "Claude X", "type": "model" }] }));
        assert_eq!((a[0].name.as_str(), a[0].tools), ("Claude X", true));
    }

    #[test]
    fn credits_from_account_or_key() {
        let acc = parse_account_credits(&json!({ "data": { "total_credits": 10.0, "total_usage": 2.5 } })).unwrap();
        assert_eq!(acc, Credits { total: Some(10.0), used: 2.5, remaining: Some(7.5), scope: "account" });
        let key = parse_key_credits(&json!({ "data": { "limit": null, "usage": 1.25, "limit_remaining": null } })).unwrap();
        assert_eq!(key, Credits { total: None, used: 1.25, remaining: None, scope: "key" });
    }

    #[test]
    fn accumulator_reads_cost_and_gemini_signatures() {
        let mut acc = Accumulator::default();
        let mut ev = vec![];
        let chunks = [
            r#"{"choices":[{"index":0,"delta":{"tool_calls":[{"id":"a","type":"function","function":{"name":"f","arguments":"{}"},"extra_content":{"google":{"thought_signature":"sig"}}}]}}]}"#,
            r#"{"choices":[{"index":0,"delta":{"tool_calls":[{"id":"b","type":"function","function":{"name":"g","arguments":"{\"x\":1}"}}]},"finish_reason":"tool_calls"}]}"#,
            r#"{"choices":[],"usage":{"prompt_tokens":194,"completion_tokens":2,"cost":0.00095}}"#,
        ];
        for c in chunks {
            acc.feed(c, &mut ev).unwrap();
        }
        let out = acc.finish();
        assert_eq!(out.cost_usd, Some(0.00095));
        assert_eq!(out.tool_calls.len(), 2);
        assert_eq!(out.tool_calls[0].extra_content, Some(json!({ "google": { "thought_signature": "sig" } })));
        assert_eq!((out.tool_calls[1].id.as_str(), out.tool_calls[1].arguments.as_str()), ("b", "{\"x\":1}"));
        let wire = serde_json::to_value(&out).unwrap();
        assert_eq!(wire["costUsd"], json!(0.00095));
        assert_eq!(wire["toolCalls"][0]["extraContent"]["google"]["thought_signature"], json!("sig"));
        assert!(wire["toolCalls"][1].get("extraContent").is_none());
    }

    #[test]
    fn key_cleanup_and_last4() {
        assert_eq!(clean_key("  sk-abc123  \n").unwrap(), "sk-abc123");
        assert!(clean_key("   ").is_err());
        assert!(clean_key("sk abc").is_err());
        assert_eq!(key_info(Provider::Openai, "sk-abc123").last4, "c123");
        assert_eq!(key_info(Provider::Openai, "ab").last4, "ab");
        assert_eq!(serde_json::to_value(key_info(Provider::Google, "AIzaXYZ1")).unwrap(), json!({ "provider": "google", "last4": "XYZ1" }));
    }

    /// Grava, lê e apaga uma credencial de teste no cofre real do sistema.
    #[test]
    #[ignore]
    fn keyring_roundtrip() {
        let entry = keyring::v1::Entry::new(KEYRING_SERVICE, "opendoo-test").unwrap();
        entry.set_password("segredo-de-teste").unwrap();
        assert_eq!(entry.get_password().unwrap(), "segredo-de-teste");
        entry.delete_credential().unwrap();
        assert!(matches!(entry.get_password(), Err(keyring::v1::Error::NoEntry)));
    }

    /// Uma chamada real por provedor com uma chave obviamente inválida: confere o endereço e o 401 traduzido.
    #[tokio::test]
    #[ignore]
    async fn invalid_keys_are_refused() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let cloud = CloudAi::new();
        for p in [Provider::Openrouter, Provider::Openai, Provider::Anthropic, Provider::Google] {
            let err = get_json(p, validation_request(&cloud.http, p, "sk-invalid")).await.unwrap_err();
            assert!(err.starts_with("The key was refused"), "{p:?}: {err}");
        }
    }

    /// Chat de verdade quando há uma chave em `OPENDOO_TEST_<PROVEDOR>_KEY` (e o modelo em `..._MODEL`).
    #[tokio::test]
    #[ignore]
    async fn real_chat_with_env_key() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let cloud = CloudAi::new();
        let defaults = [
            (Provider::Openrouter, "openai/gpt-4o-mini"),
            (Provider::Openai, "gpt-4o-mini"),
            (Provider::Anthropic, "claude-haiku-4-5"),
            (Provider::Google, "gemini-2.5-flash"),
        ];
        for (p, default_model) in defaults {
            let var = format!("OPENDOO_TEST_{}_KEY", p.id().to_uppercase());
            let Ok(key) = std::env::var(&var) else { continue };
            let model = std::env::var(format!("OPENDOO_TEST_{}_MODEL", p.id().to_uppercase())).unwrap_or_else(|_| default_model.into());
            let mut r = req(p);
            r.model = model;
            r.tool_choice = None;
            r.messages = vec![json!({ "role": "user", "content": "Responda só: ok" })];
            let cancel = Notify::new();
            let resp = open_stream(&cloud, &r, &key, &cancel).await.unwrap().unwrap();
            let mut acc = Accumulator::default();
            let mut ev = vec![];
            let mut parser = crate::local::SseParser::default();
            let bytes = resp.bytes().await.unwrap();
            for payload in parser.push(&bytes) {
                if acc.feed(&payload, &mut ev).unwrap() {
                    break;
                }
            }
            let out = acc.finish();
            assert!(!out.content.is_empty(), "{p:?}");
            println!("{p:?}: {:?} tokens={:?}/{:?} cost={:?}", out.content, out.prompt_tokens, out.completion_tokens, out.cost_usd);
        }
    }
}
