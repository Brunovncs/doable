//! O OpenDoo se chamava Doable até a 0.3.0. Quem atualiza chega com os dados no nome antigo: as pastas em
//! %LOCALAPPDATA% e %APPDATA% (configurações, histórico no WebView2, MCPs e agentes instalados) e as chaves de API no
//! cofre do sistema. O instalador tira o programa antigo; o resto muda de nome aqui, na primeira vez que o app abre.

use std::path::Path;

/// O identificador do app (`identifier` no tauri.conf.json): nome das pastas de dados e do serviço no cofre.
pub const IDENTIFIER: &str = "app.opendoo.desktop";
/// O identificador do Doable.
pub const OLD_IDENTIFIER: &str = "app.doable.desktop";

/// Leva as pastas de dados do Doable para o nome novo, antes de o WebView2 abrir a dele. Só quando a nova ainda não
/// existe: nada que o OpenDoo já gravou é trocado. Se a antiga estiver em uso, fica onde está e o app abre sem ela.
pub fn move_data_dirs() {
    for var in ["LOCALAPPDATA", "APPDATA"] {
        if let Some(base) = std::env::var_os(var) {
            move_dir(&Path::new(&base).join(OLD_IDENTIFIER), &Path::new(&base).join(IDENTIFIER));
        }
    }
}

fn move_dir(old: &Path, new: &Path) {
    if old.is_dir() && !new.exists() {
        let _ = std::fs::rename(old, new);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifier_matches_tauri_conf() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["identifier"], IDENTIFIER);
    }

    #[test]
    fn moves_only_when_the_new_folder_is_missing() {
        let base = std::env::temp_dir().join(format!("opendoo-legacy-{}", std::process::id()));
        let (old, new) = (base.join("old"), base.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("a.txt"), "doable").unwrap();

        move_dir(&old, &new);
        assert!(!old.exists());
        assert_eq!(std::fs::read_to_string(new.join("a.txt")).unwrap(), "doable");

        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("a.txt"), "outro").unwrap();
        move_dir(&old, &new);
        assert!(old.exists(), "a pasta nova já existe: a antiga fica");
        assert_eq!(std::fs::read_to_string(new.join("a.txt")).unwrap(), "doable");

        std::fs::remove_dir_all(&base).unwrap();
    }
}
