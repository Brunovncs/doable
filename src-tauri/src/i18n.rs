//! O idioma dos textos que saem do Rust: erros, avisos e resultados que a pessoa vê. O app avisa o idioma ao abrir e
//! ao trocar (`set_language`); os MCPs embutidos (`opendoo --mcp`) recebem `--lang <código>` de quem os abre. O padrão
//! é o inglês, como no app.
//!
//! Os textos ficam no lugar onde são usados, nos três idiomas: `tr!("Not found", "Não encontrado", "No encontrado")`.

use std::sync::atomic::{AtomicU8, Ordering};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Lang {
    En,
    Pt,
    Es,
}

static LANG: AtomicU8 = AtomicU8::new(0);

pub fn lang() -> Lang {
    match LANG.load(Ordering::Relaxed) {
        1 => Lang::Pt,
        2 => Lang::Es,
        _ => Lang::En,
    }
}

/// O código do app ("en", "pt-BR", "es"); outro qualquer vira inglês.
pub fn set(code: &str) {
    LANG.store(parse(code), Ordering::Relaxed);
}

fn parse(code: &str) -> u8 {
    match code {
        "pt-BR" | "pt" => 1,
        "es" => 2,
        _ => 0,
    }
}

/// O código do idioma de agora, para passar adiante (`--lang` dos MCPs embutidos).
pub fn code() -> &'static str {
    match lang() {
        Lang::En => "en",
        Lang::Pt => "pt-BR",
        Lang::Es => "es",
    }
}

/// O texto do idioma de agora. Os três braços têm de ser do mesmo tipo: `&str` com `&str`, `String` com `String`.
#[macro_export]
macro_rules! tr {
    ($en:expr, $pt:expr, $es:expr $(,)?) => {
        match $crate::i18n::lang() {
            $crate::i18n::Lang::En => $en,
            $crate::i18n::Lang::Pt => $pt,
            $crate::i18n::Lang::Es => $es,
        }
    };
}

#[tauri::command]
pub fn set_language(lang: String) {
    set(&lang);
}

/// O idioma escolhido no instalador (`Language` em HKLM\Software\OpenDoo\OpenDoo, ou no HKCU numa instalação por
/// usuário). `None` fora do Windows ou sem instalador, como no `tauri dev`.
#[tauri::command]
pub fn installer_language() -> Option<String> {
    #[cfg(windows)]
    {
        use winreg::RegKey;
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            let value: Option<String> = RegKey::predef(root).open_subkey(r"Software\OpenDoo\OpenDoo").ok().and_then(|k| k.get_value("Language").ok());
            if let Some(value) = value.filter(|v| matches!(v.as_str(), "en" | "pt-BR" | "es")) {
                return Some(value);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    // Sem mexer no idioma global: os testes rodam em paralelo, e outros conferem textos.
    #[test]
    fn parses_app_codes() {
        assert_eq!(parse("pt-BR"), 1);
        assert_eq!(parse("es"), 2);
        assert_eq!(parse("en"), 0);
        assert_eq!(parse("xx"), 0);
    }
}
