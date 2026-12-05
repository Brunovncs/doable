//! As travas de caminho que valem para todas as ferramentas (rede, links, pastas privadas) e o caminhador de pastas
//! que todas usam, para que nenhuma esqueça uma delas.

use std::{
    path::{Component, Path, PathBuf},
    time::Instant,
};

/// Um caminho de rede (`\\servidor\pasta`, `\\?\UNC\...`) ou de dispositivo (`\\.\...`). Abrir um caminho de rede
/// entrega a identidade do Windows (o hash da senha) a quem controla o servidor, então ele é recusado antes de
/// qualquer abertura.
pub fn is_network(path: &Path) -> bool {
    let lower = path.to_string_lossy().replace('/', "\\").to_lowercase();
    for prefix in [r"\\?\", r"\??\", r"\\.\"] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            let drive = rest.as_bytes().get(1) == Some(&b':');
            return rest.starts_with(r"unc\") || !(drive || rest.starts_with("volume{"));
        }
    }
    lower.starts_with(r"\\")
}

/// O caminho passa por um link (symlink ou junção) que leva à rede. Confere lendo só os próprios links, sem abrir
/// o alvo, ao contrário de `canonicalize`, que abriria.
pub fn reaches_network(path: &Path) -> bool {
    reaches(path, 0)
}

fn reaches(path: &Path, hops: u32) -> bool {
    if is_network(path) {
        return true;
    }
    // Uma corrente comprida de links é mais provável truque que uso de verdade.
    if hops > 16 {
        return true;
    }
    let mut current = PathBuf::new();
    for part in path.components() {
        current.push(part);
        if !matches!(part, Component::Normal(_)) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(&current) else { return false };
        if is_link(&meta) {
            let Ok(target) = std::fs::read_link(&current) else { return true };
            let target = if target.is_absolute() || is_network(&target) { target } else { current.parent().map(|p| p.join(&target)).unwrap_or(target) };
            if reaches(&target, hops + 1) {
                return true;
            }
        }
    }
    false
}

/// Um atalho (.lnk) ou atalho de internet (.url) que leva a um caminho de rede, pelo alvo, pela pasta de trabalho ou
/// pelo ícone (o Explorer abre o ícone só de mostrar o atalho). Lê só os bytes do próprio atalho.
pub fn shortcut_reaches_network(bytes: &[u8]) -> bool {
    // No .lnk, o LinkInfo marca com o bit 2 quando o alvo está num compartilhamento de rede.
    if lnk_info_flags(bytes).is_some_and(|f| f & 0x2 != 0) {
        return true;
    }
    let utf16 = |skip: usize| {
        let units: Vec<u16> = bytes.get(skip..).unwrap_or_default().as_chunks::<2>().0.iter().map(|&c| u16::from_le_bytes(c)).collect();
        String::from_utf16_lossy(&units)
    };
    [String::from_utf8_lossy(bytes).into_owned(), utf16(0), utf16(1)].iter().any(|text| mentions_network(&text.to_lowercase()))
}

/// O texto tem um `\\servidor` ou um `file://servidor`.
fn mentions_network(lower: &str) -> bool {
    let unc = lower.match_indices(r"\\").any(|(i, _)| lower[i + 2..].chars().next().is_some_and(char::is_alphanumeric));
    let file_host = lower.match_indices("file://").any(|(i, _)| lower[i + 7..].chars().next().is_some_and(|c| c != '/' && !c.is_whitespace()));
    unc || file_host || lower.contains(r"\\?\unc\")
}

/// Os LinkInfoFlags de um .lnk (MS-SHLLINK): 0 se o atalho não tem LinkInfo, `None` se não é um .lnk.
fn lnk_info_flags(b: &[u8]) -> Option<u32> {
    let u32_at = |at: usize| b.get(at..at + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]));
    if u32_at(0)? != 0x4C {
        return None;
    }
    let flags = u32_at(0x14)?;
    let mut at = 0x4C;
    if flags & 0x1 != 0 {
        at += 2 + b.get(at..at + 2).map(|s| u16::from_le_bytes([s[0], s[1]]))? as usize;
    }
    if flags & 0x2 == 0 {
        return Some(0);
    }
    u32_at(at + 8)
}

/// Um nome de pasta ou arquivo onde moram senhas, configurações dos programas ou coisas do sistema.
pub fn is_private_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.starts_with('.')
        || lower.starts_with('$')
        || matches!(lower.as_str(), "appdata" | "application data" | "local settings" | "system volume information")
}

/// Marcado como oculto no Windows.
pub fn is_hidden(meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x2 != 0
    }
    #[cfg(not(windows))]
    {
        let _ = meta;
        false
    }
}

/// Algum pedaço de `path` abaixo de `base` é privado: AppData, `.ssh`, `$RECYCLE.BIN`, ou marcado como oculto.
/// `path` já está dentro de `base`.
pub fn private_below(path: &Path, base: &Path) -> bool {
    let (p, b) = (path.to_string_lossy(), base.to_string_lossy());
    let b = b.trim_end_matches(['\\', '/']);
    let Some(rest) = p.get(b.len()..) else { return false };
    let mut current = PathBuf::from(format!("{b}\\"));
    for name in rest.split(['\\', '/']).filter(|n| !n.is_empty()) {
        current.push(name);
        if is_private_name(name) || std::fs::symlink_metadata(&current).is_ok_and(|m| is_hidden(&m)) {
            return true;
        }
    }
    false
}

/// Um link de verdade: symlink ou junção (ponto de montagem). Os arquivos do OneDrive que estão só na nuvem também
/// são pontos de reanálise, mas com outra marca, e são arquivos normais para quem lista; o Windows separa os dois
/// pelo bit "name surrogate" da marca, que é o que `is_symlink` confere.
pub fn is_link(meta: &std::fs::Metadata) -> bool {
    meta.file_type().is_symlink()
}

/// Um arquivo que está só na nuvem (OneDrive, Dropbox...): o tamanho aparece, mas ler o conteúdo faz o Windows
/// baixar o arquivo inteiro.
pub fn is_cloud_only(meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // OFFLINE, RECALL_ON_OPEN e RECALL_ON_DATA_ACCESS.
        meta.file_attributes() & (0x1000 | 0x4_0000 | 0x40_0000) != 0
    }
    #[cfg(not(windows))]
    {
        let _ = meta;
        false
    }
}

/// Um arquivo ou pasta achado pelo caminhador. `depth` 1 é o que está direto numa das pastas de partida.
pub struct Entry {
    pub path: PathBuf,
    pub meta: std::fs::Metadata,
    pub depth: usize,
}

#[derive(Default)]
pub struct WalkEnd {
    /// O prazo acabou antes de percorrer tudo.
    pub partial: bool,
    /// Pastas e arquivos privados (AppData, ocultos, `.ssh`...) que ficaram de fora.
    pub private_skipped: u64,
    /// Links (symlinks e junções) que não foram seguidos.
    pub links_skipped: u64,
}

/// Percorre as pastas sem seguir links e sem entrar no que é privado. `visit` recebe cada arquivo e cada pasta
/// (antes de entrar nela); numa pasta, devolver `false` faz o caminhador não entrar.
pub fn walk_tree(roots: &[PathBuf], deadline: Option<Instant>, mut visit: impl FnMut(&Entry) -> bool) -> WalkEnd {
    let mut end = WalkEnd::default();
    let mut stack: Vec<(PathBuf, usize)> = roots.iter().rev().map(|r| (r.clone(), 0)).collect();
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            if deadline.is_some_and(|d| Instant::now() > d) {
                end.partial = true;
                return end;
            }
            let Ok(meta) = entry.metadata() else { continue };
            if is_link(&meta) {
                end.links_skipped += 1;
                continue;
            }
            if is_private_name(&entry.file_name().to_string_lossy()) || is_hidden(&meta) {
                end.private_skipped += 1;
                continue;
            }
            let item = Entry { path: entry.path(), meta, depth: depth + 1 };
            if visit(&item) && item.meta.is_dir() {
                stack.push((item.path, item.depth));
            }
        }
    }
    end
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn network_paths() {
        assert!(is_network(Path::new(r"\\servidor\pasta\a.txt")));
        assert!(is_network(Path::new("//servidor/pasta")));
        assert!(is_network(Path::new(r"\\?\UNC\servidor\pasta")));
        assert!(is_network(Path::new(r"\??\UNC\servidor\pasta")));
        assert!(is_network(Path::new(r"\\.\PhysicalDrive0")));
        assert!(!is_network(Path::new(r"\\?\C:\Users\Ana")));
        assert!(!is_network(Path::new(r"C:\Users\Ana")));
        assert!(!is_network(Path::new(r"\\?\Volume{0b1c}\x")));
        assert!(!reaches_network(Path::new(r"C:\nao\existe\mesmo")));
        assert!(reaches_network(Path::new(r"\\servidor\x")));
    }

    fn lnk(flags: u32, tail: &[u8]) -> Vec<u8> {
        let mut b = vec![0u8; 0x4C];
        b[0] = 0x4C;
        b[0x14..0x18].copy_from_slice(&flags.to_le_bytes());
        b.extend_from_slice(tail);
        b
    }

    #[test]
    fn shortcuts_to_the_network() {
        // LinkInfo com o bit de rede, sem nenhum texto de caminho.
        let mut info = vec![0u8; 28];
        info[8] = 0x2;
        assert!(shortcut_reaches_network(&lnk(0x2, &info)));
        // Caminho local no LinkInfo: não é rede.
        info[8] = 0x1;
        let utf16 = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        let mut local = lnk(0x2 | 0x80, &info);
        local.extend(utf16(r"C:\Users\Ana\Documents\nota.txt"));
        assert!(!shortcut_reaches_network(&local));
        // Ícone em \\servidor, em UTF-16 começando num byte ímpar.
        let mut icon = lnk(0x80, &[7]);
        icon.extend(utf16(r"\\maquina\icones\a.ico"));
        assert!(shortcut_reaches_network(&icon));
        assert!(shortcut_reaches_network(b"[InternetShortcut]\r\nURL=file://servidor/pasta/a.pdf\r\n"));
        assert!(shortcut_reaches_network(b"[InternetShortcut]\r\nURL=https://gov.br\r\nIconFile=\\\\srv\\x.ico\r\n"));
        assert!(!shortcut_reaches_network(b"[InternetShortcut]\r\nURL=file:///C:/Users/Ana/a.pdf\r\n"));
        assert!(!shortcut_reaches_network(b"[InternetShortcut]\r\nURL=https://gov.br/\r\n"));
    }

    #[test]
    fn private_names() {
        for name in [".ssh", ".aws", ".gnupg", "AppData", "$RECYCLE.BIN", "System Volume Information"] {
            assert!(is_private_name(name), "{name}");
        }
        for name in ["Documents", "Fotos 2024", "app.data"] {
            assert!(!is_private_name(name), "{name}");
        }
        assert!(private_below(Path::new(r"D:\Backup\.ssh\id_rsa"), Path::new(r"D:\")));
        assert!(private_below(Path::new(r"D:\$RECYCLE.BIN\x"), Path::new("D:\\")));
        assert!(!private_below(Path::new(r"D:\Fotos\2024\a.jpg"), Path::new(r"D:\")));
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("opendoo-paths-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn walker_skips_private_and_links() {
        let dir = temp_dir("walk");
        std::fs::create_dir_all(dir.join("fotos").join("viagem")).unwrap();
        std::fs::create_dir_all(dir.join(".ssh")).unwrap();
        std::fs::create_dir_all(dir.join("AppData").join("Roaming")).unwrap();
        std::fs::write(dir.join("fotos").join("viagem").join("a.jpg"), b"a").unwrap();
        std::fs::write(dir.join(".ssh").join("id_rsa"), b"segredo").unwrap();
        std::fs::write(dir.join("AppData").join("Roaming").join("senhas.json"), b"{}").unwrap();
        std::fs::write(dir.join("nota.txt"), b"n").unwrap();
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // Uma junção (não precisa de administrador) apontando para a pasta privada.
            let made = std::process::Command::new("cmd")
                .args(["/d", "/c", "mklink", "/J"])
                .arg(dir.join("atalho"))
                .arg(dir.join(".ssh"))
                .creation_flags(crate::process::NO_WINDOW)
                .output()
                .is_ok_and(|o| o.status.success());
            assert!(made);
        }
        let mut files = vec![];
        let end = walk_tree(std::slice::from_ref(&dir), None, |e| {
            if e.meta.is_file() {
                files.push(e.path.file_name().unwrap().to_string_lossy().into_owned());
            }
            true
        });
        files.sort();
        assert_eq!(files, ["a.jpg", "nota.txt"]);
        assert_eq!(end.private_skipped, 2);
        #[cfg(windows)]
        assert_eq!(end.links_skipped, 1);
        assert!(!end.partial);
        let _ = std::fs::remove_dir_all(dir);
    }
}
