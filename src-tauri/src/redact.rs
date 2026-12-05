//! Esconde chaves e tokens no texto que os CLIs e MCPs imprimem antes de ele chegar à tela. A pessoa pode copiar um erro
//! para uma issue pública; o que parece segredo sai como `[oculto]`.

fn hidden() -> &'static str {
    tr!("[hidden]", "[oculto]", "[oculto]")
}

/// Começos de chave dos provedores que o OpenDoo conecta (e dos que um MCP pode receber no ambiente).
const KEY_PREFIXES: &[&str] = &["sk-", "ghp_", "gho_", "ghu_", "ghs_", "github_pat_", "AIza", "xai-", "glpat-", "hf_", "ya29."];

/// Campos cujo valor é segredo, soltos (`token=xyz`, `token:xyz`) ou numa URL (`?api_key=xyz&...`).
const SECRET_FIELDS: &[&str] = &["api_key=", "apikey=", "key=", "token=", "access_token=", "refresh_token=", "password=", "secret="];

/// Nomes de campo seguidos de `:` ou `=` e do segredo: `"token": "xyz"` (JSON), `password: xyz`, `Authorization: Bearer xyz`.
const SECRET_NAMES: &[&str] = &[
    "token",
    "access_token",
    "refresh_token",
    "id_token",
    "auth_token",
    "api_key",
    "apikey",
    "api-key",
    "x-api-key",
    "password",
    "passwd",
    "secret",
    "client_secret",
    "private_key",
    "authorization",
    "proxy-authorization",
];

/// Esquemas de credencial que vêm antes do segredo num cabeçalho (`Authorization: Bearer xyz`).
const SCHEMES: &[&str] = &["bearer", "basic", "token"];

#[derive(Clone, Copy, PartialEq)]
enum State {
    Plain,
    /// Veio o nome de um campo secreto; falta o `:` ou o `=`.
    Named,
    /// A próxima palavra é o segredo.
    Hide,
    /// Veio "Bearer" fora de um cabeçalho: a próxima palavra só sai se parecer um token.
    Scheme,
}

pub fn redact(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut state = State::Plain;
    for piece in split_keep(text) {
        if piece.chars().all(is_separator) {
            out.push_str(piece);
            // Entre o nome e o valor só cabem espaços e aspas (`"token": "x"`); outra pontuação desarma.
            if !piece.chars().all(|c| c.is_whitespace() || c == '"' || c == '\'') {
                state = State::Plain;
            }
            continue;
        }
        let lower = piece.to_ascii_lowercase();
        match state {
            State::Hide if SCHEMES.contains(&lower.as_str()) => out.push_str(piece),
            State::Hide => {
                out.push_str(if lower == "null" { piece } else { hidden() });
                state = State::Plain;
            }
            State::Named if piece == ":" || piece == "=" => {
                out.push_str(piece);
                state = State::Hide;
            }
            State::Scheme if looks_like_token(piece) => {
                out.push_str(hidden());
                state = State::Plain;
            }
            _ => {
                state = State::Plain;
                if lower.strip_suffix(':').or_else(|| lower.strip_suffix('=')).is_some_and(|n| SECRET_NAMES.contains(&n)) {
                    out.push_str(piece);
                    state = State::Hide;
                } else if SECRET_NAMES.contains(&lower.as_str()) {
                    out.push_str(piece);
                    state = State::Named;
                } else if lower == "bearer" {
                    out.push_str(piece);
                    state = State::Scheme;
                } else if is_secret_word(piece) {
                    out.push_str(hidden());
                } else {
                    out.push_str(&hide_fields(piece));
                }
            }
        }
    }
    out
}

/// Um token de verdade: comprido, sem espaço, e com letras e números misturados (não "of", não "token").
fn looks_like_token(word: &str) -> bool {
    word.len() >= 16
        && word.bytes().all(|b| b.is_ascii_alphanumeric() || b"-._~+/=".contains(&b))
        && word.bytes().any(|b| b.is_ascii_digit())
        && word.bytes().any(|b| b.is_ascii_alphabetic())
}

/// Troca o valor de cada campo secreto que começa a palavra ou vem depois de `?` ou `&`, até o próximo `&`.
fn hide_fields(word: &str) -> String {
    let lower = word.to_ascii_lowercase();
    let mut out = String::with_capacity(word.len());
    let mut at = 0;
    while at < word.len() {
        let field = SECRET_FIELDS.iter().find(|f| lower[at..].starts_with(*f) && (at == 0 || matches!(word.as_bytes()[at - 1], b'?' | b'&')));
        // `token:xyz` colado, no começo da palavra.
        let colon =
            (at == 0).then(|| SECRET_NAMES.iter().find(|n| lower.len() > n.len() + 1 && lower.starts_with(*n) && lower.as_bytes()[n.len()] == b':')).flatten();
        match (field, colon) {
            (Some(f), _) => {
                let value_start = at + f.len();
                let value_end = word[value_start..].find('&').map_or(word.len(), |i| value_start + i);
                out.push_str(&word[at..value_start]);
                if value_end > value_start {
                    out.push_str(hidden());
                }
                at = value_end;
            }
            (None, Some(name)) => {
                out.push_str(&word[..name.len() + 1]);
                out.push_str(hidden());
                at = word.len();
            }
            (None, None) => {
                let next = word[at..].char_indices().nth(1).map_or(word.len(), |(i, _)| at + i);
                out.push_str(&word[at..next]);
                at = next;
            }
        }
    }
    out
}

fn is_secret_word(word: &str) -> bool {
    let word = word.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '_' && c != '-' && c != '.');
    if word.len() < 16 {
        return false;
    }
    KEY_PREFIXES.iter().any(|p| word.starts_with(p)) || is_jwt(word) || word.starts_with("-----BEGIN")
}

/// Três partes base64url separadas por ponto, a primeira um cabeçalho JSON (`eyJ` = `{"`).
fn is_jwt(word: &str) -> bool {
    word.starts_with("eyJ")
        && word.split('.').count() == 3
        && word.split('.').all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

fn is_separator(c: char) -> bool {
    c.is_whitespace() || matches!(c, '"' | '\'' | ',' | ';' | '(' | ')' | '[' | ']' | '{' | '}' | '<' | '>' | '`')
}

/// Corta o texto em palavras e separadores, mantendo os dois, para remontar a linha igual.
fn split_keep(text: &str) -> Vec<&str> {
    let mut pieces = Vec::new();
    let mut start = 0;
    let mut in_sep = None;
    for (i, c) in text.char_indices() {
        let sep = is_separator(c);
        if in_sep.is_some_and(|s| s != sep) {
            pieces.push(&text[start..i]);
            start = i;
        }
        in_sep = Some(sep);
    }
    if start < text.len() {
        pieces.push(&text[start..]);
    }
    pieces
}

#[cfg(test)]
mod tests {
    use super::redact;

    #[test]
    fn hides_provider_keys() {
        assert_eq!(redact("invalid key sk-or-v1-0123456789abcdef0123"), "invalid key [hidden]");
        assert_eq!(redact("\"key\":\"sk-ant-api03-abcdefghijklmnop\""), "\"key\":\"[hidden]\"");
        assert_eq!(redact("GITHUB_TOKEN ghp_0123456789abcdefABCDEF"), "GITHUB_TOKEN [hidden]");
    }

    #[test]
    fn hides_values_after_labels() {
        assert_eq!(redact("Authorization: Bearer abc.def-123"), "Authorization: Bearer [hidden]");
        assert_eq!(redact("authorization: token abc123"), "authorization: token [hidden]");
        assert_eq!(redact("GET /x?a=1&api_key=12345&b=2 failed"), "GET /x?a=1&api_key=[hidden]&b=2 failed");
        assert_eq!(redact("token=12345 failed"), "token=[hidden] failed");
        assert_eq!(redact("token:12345 failed"), "token:[hidden] failed");
        assert_eq!(redact("password: hunter2 wrong"), "password: [hidden] wrong");
        assert_eq!(redact("monkey=1 ?key="), "monkey=1 ?key=");
    }

    #[test]
    fn hides_json_fields() {
        assert_eq!(redact(r#"{"token": "abc123", "user": "ana"}"#), r#"{"token": "[hidden]", "user": "ana"}"#);
        assert_eq!(redact(r#"{"access_token":"abc","n":1}"#), r#"{"access_token":"[hidden]","n":1}"#);
        assert_eq!(redact(r#"{ "Authorization" : "Bearer xyz" }"#), r#"{ "Authorization" : "Bearer [hidden]" }"#);
        assert_eq!(redact(r#"{"password": null}"#), r#"{"password": null}"#);
        // Só o nome, sem `:` depois, não esconde nada.
        assert_eq!(redact("the token expired, sign in again"), "the token expired, sign in again");
        assert_eq!(redact(r#"["token", "abc"]"#), r#"["token", "abc"]"#);
    }

    #[test]
    fn bearer_only_in_credentials() {
        assert_eq!(redact("the bearer of bad news"), "the bearer of bad news");
        assert_eq!(redact("Bearer authentication failed"), "Bearer authentication failed");
        assert_eq!(redact("sent Bearer a1b2c3d4e5f6g7h8i9j0 upstream"), "sent Bearer [hidden] upstream");
    }

    #[test]
    fn hides_jwts() {
        let jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";
        assert_eq!(redact(&format!("session {jwt} expired")), "session [hidden] expired");
    }

    #[test]
    fn keeps_ordinary_errors() {
        let line = "Error: Cannot find module 'C:\\Users\\a\\node_modules\\x' (code ENOENT) at sk-ip";
        assert_eq!(redact(line), line);
        assert_eq!(redact("  dois   espaços  "), "  dois   espaços  ");
    }
}
