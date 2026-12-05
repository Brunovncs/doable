//! Documentos: listar os da pessoa e ler o texto de PDF, Word (.docx), Excel (.xlsx), CSV, OFX e texto puro.

use std::{
    collections::HashMap,
    io::{Cursor, Read},
    path::{Path, PathBuf},
    time::{Duration, Instant, SystemTime},
};

use serde_json::{Value, json};

use super::{arg_str, clip_chars, is_cloud_only, readable, tidy, totals, user_folder, walk_tree, ymd};

const LIST_CAP: usize = 300;
const TEXT_CAP: usize = 40_000;
/// Os limites do próprio Excel (XFD1048576). Uma referência além disso (`ZZZZZZZZZZZ1`) só existe em arquivo feito
/// para derrubar quem lê: reservar a linha inteira pediria terabytes.
pub(super) const MAX_COLUMNS: usize = 16_384;
const MAX_ROWS: usize = 1_048_576;
/// Células lidas no total de um .xlsx, somando todas as planilhas.
const MAX_CELLS: usize = 2_000_000;
/// CSV e OFX são lidos inteiros para as somas, até este tamanho.
const TABLE_READ_CAP: u64 = 50 * 1024 * 1024;
const PDF_PAGES: usize = 300;
const PDF_BUDGET: Duration = Duration::from_secs(25);
const LISTED: &[&str] = &["pdf", "docx", "xlsx", "xls", "csv", "ofx", "txt", "md", "odt"];
const PLAIN: &[&str] = &["txt", "md", "csv", "tsv", "ofx", "json", "xml", "log"];

pub fn list(args: &Value) -> Result<Value, String> {
    let roots: Vec<PathBuf> = match args["pasta"].as_str().map(str::trim).filter(|s| !s.is_empty()) {
        Some(raw) => {
            let p = readable(raw)?;
            if !p.is_dir() {
                let p = tidy(&p);
                return Err(tr!(format!("{p} is not a folder."), format!("{p} não é uma pasta."), format!("{p} no es una carpeta.")));
            }
            vec![p]
        }
        None => ["Documents", "Downloads", "Desktop"].into_iter().map(user_folder).filter(|p| p.is_dir()).collect(),
    };
    let mut found: Vec<(SystemTime, PathBuf, u64, bool)> = vec![];
    let mut seen = std::collections::HashSet::new();
    let end = walk_tree(&roots, Some(Instant::now() + Duration::from_secs(10)), |e| {
        let name = e.path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if e.meta.is_dir() {
            return e.depth <= 3 && !name.eq_ignore_ascii_case("node_modules");
        }
        // "~$relatorio.docx" é o arquivo de trava que o Office cria enquanto o documento está aberto.
        if !name.starts_with("~$") && LISTED.contains(&extension(&e.path).as_str()) && seen.insert(e.path.to_string_lossy().to_lowercase()) {
            found.push((e.meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), e.path.clone(), e.meta.len(), is_cloud_only(&e.meta)));
        }
        true
    });
    let partial = end.partial;
    found.sort_by_key(|f| std::cmp::Reverse(f.0));
    let total = found.len();
    let docs: Vec<Value> = found
        .into_iter()
        .take(LIST_CAP)
        .map(|(modified, path, size, cloud)| {
            let mut doc = json!({
                "nome": path.file_name().map(|n| n.to_string_lossy().into_owned()),
                "caminho": tidy(&path),
                "tipo": extension(&path),
                "tamanho_kb": size.div_ceil(1024),
                "modificado": ymd(modified),
            });
            if cloud {
                doc["so_na_nuvem"] = json!(true);
            }
            doc
        })
        .collect();
    Ok(json!({
        "pastas": roots.iter().map(|p| tidy(p)).collect::<Vec<_>>(),
        "documentos": docs,
        "total_encontrado": total,
        "mostrando": total.min(LIST_CAP),
        "parcial": partial,
        "observacao": tr!(
            "Newest first, up to 3 levels of subfolders, skipping hidden folders and AppData. To read one, use doc_read with the path. The ones marked so_na_nuvem are only in OneDrive: reading them makes Windows download the file.",
            "Os mais recentes primeiro, até 3 níveis de subpastas, fora pastas ocultas e AppData. Para ler um deles, use doc_read com o caminho. Os marcados com so_na_nuvem estão só no OneDrive: lê-los faz o Windows baixar o arquivo.",
            "Los más recientes primero, hasta 3 niveles de subcarpetas, sin carpetas ocultas ni AppData. Para leer uno, usa doc_read con la ruta. Los marcados con so_na_nuvem están solo en OneDrive: leerlos hace que Windows descargue el archivo."
        ),
    }))
}

fn extension(path: &Path) -> String {
    path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

pub fn read(args: &Value) -> Result<Value, String> {
    let path = readable(arg_str(args, "arquivo")?)?;
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        let path = tidy(&path);
        return Err(tr!(format!("{path} is not a file."), format!("{path} não é um arquivo."), format!("{path} no es un archivo.")));
    }
    let max_rows = args["max_linhas"].as_u64().map(|n| n.clamp(1, 5000) as usize);
    let sheet = args["planilha"].as_str().map(str::trim).filter(|s| !s.is_empty());
    let kind = extension(&path);
    let cap = if kind == "pdf" { 60 } else { 100 } * 1024 * 1024;
    if meta.len() > cap {
        let (size, cap) = (meta.len() / (1024 * 1024), cap / (1024 * 1024));
        return Err(tr!(
            format!("The file is {size} MB; I read up to {cap} MB."),
            format!("O arquivo tem {size} MB; leio até {cap} MB."),
            format!("El archivo tiene {size} MB; leo hasta {cap} MB.")
        ));
    }
    let mut extra = serde_json::Map::new();
    let mut note = None;
    let mut totals = None;
    let mut text = match kind.as_str() {
        k if PLAIN.contains(&k) => {
            let table = matches!(k, "csv" | "tsv" | "ofx");
            let cap = if table { TABLE_READ_CAP } else { 4 * 1024 * 1024 };
            let mut bytes = vec![];
            std::fs::File::open(&path).and_then(|f| f.take(cap).read_to_end(&mut bytes)).map_err(|e| e.to_string())?;
            let (text, encoding) = decode_text(&bytes);
            extra.insert("codificacao".into(), json!(encoding));
            if table {
                let found = if k == "ofx" || text.contains("<STMTTRN>") { totals::ofx_totals(&text) } else { totals::csv_totals(&text) };
                totals = found.map(|mut t| {
                    t["parcial"] = json!(meta.len() > cap);
                    t
                });
            }
            match max_rows {
                Some(n) => text.lines().take(n).collect::<Vec<_>>().join("\n"),
                None => text,
            }
        }
        "docx" => docx_text(&std::fs::read(&path).map_err(|e| e.to_string())?)?,
        "xlsx" | "xlsm" => {
            let book = xlsx_read(&std::fs::read(&path).map_err(|e| e.to_string())?, sheet, max_rows.unwrap_or(200))?;
            extra.insert("planilhas".into(), json!(book.sheets));
            extra.insert("linhas_lidas".into(), json!(book.rows));
            if book.cut {
                note = Some(
                    tr!(
                        "Only the first rows of each sheet: ask for more with max_linhas, or for a single sheet with planilha.",
                        "Só as primeiras linhas de cada planilha: peça mais com max_linhas, ou uma planilha só com planilha.",
                        "Solo las primeras filas de cada hoja: pide más con max_linhas, o una sola hoja con planilha."
                    )
                    .to_owned(),
                );
            }
            if book.too_big {
                note = Some(tr!(
                    format!(
                        "The spreadsheet has more than {MAX_CELLS} cells (or goes past Excel's limits) and I stopped reading there: the text and the totals cover only the beginning."
                    ),
                    format!("A planilha passou de {MAX_CELLS} células (ou dos limites do Excel) e parei de ler ali: o texto e as somas cobrem só o começo."),
                    format!(
                        "La hoja de cálculo supera las {MAX_CELLS} celdas (o los límites de Excel) y dejé de leer ahí: el texto y las sumas cubren solo el comienzo."
                    )
                ));
            }
            if !book.tables.is_empty() {
                totals = Some(json!({ "tabelas": book.tables, "parcial": book.too_big }));
            }
            book.text
        }
        "pdf" => {
            let pdf = pdf_text(std::fs::read(&path).map_err(|e| e.to_string())?)?;
            extra.insert("paginas".into(), json!(pdf.pages));
            extra.insert("paginas_lidas".into(), json!(pdf.read));
            if pdf.text.chars().filter(|c| c.is_alphanumeric()).count() < 20 && pdf.stop.is_none() {
                note = Some(
                    tr!(
                        "This PDF has no text to read: it looks like a scanned image (photo or scanner). Getting the text out would need OCR.",
                        "Este PDF não tem texto para ler: parece ser uma imagem digitalizada (foto ou scanner). Seria preciso OCR para tirar o texto.",
                        "Este PDF no tiene texto para leer: parece una imagen escaneada (foto o escáner). Haría falta OCR para sacar el texto."
                    )
                    .into(),
                );
            }
            note = pdf.stop.or(note);
            pdf.text
        }
        "xls" => {
            return Err(tr!(
                "I can't read .xls spreadsheets yet (Excel's old format). Open it in Excel and save it as .xlsx or .csv.",
                "Ainda não leio planilhas .xls (o formato antigo do Excel). Abra no Excel e salve como .xlsx ou .csv.",
                "Todavía no leo hojas de cálculo .xls (el formato antiguo de Excel). Ábrela en Excel y guárdala como .xlsx o .csv."
            )
            .into());
        }
        "doc" => {
            return Err(tr!(
                "I can't read .doc documents yet (Word's old format). Open it in Word and save it as .docx.",
                "Ainda não leio documentos .doc (o formato antigo do Word). Abra no Word e salve como .docx.",
                "Todavía no leo documentos .doc (el formato antiguo de Word). Ábrelo en Word y guárdalo como .docx."
            )
            .into());
        }
        "odt" | "ods" => {
            return Err(tr!(
                "I can't read LibreOffice files (.odt, .ods) yet. Save it as .docx, .xlsx or PDF.",
                "Ainda não leio arquivos do LibreOffice (.odt, .ods). Salve como .docx, .xlsx ou PDF.",
                "Todavía no leo archivos de LibreOffice (.odt, .ods). Guárdalo como .docx, .xlsx o PDF."
            )
            .into());
        }
        other => {
            return Err(tr!(
                format!("I don't know how to read .{other} files. I read PDF, .docx, .xlsx, .csv, .ofx, .txt, .md, .json and .xml."),
                format!("Não sei ler arquivos .{other}. Leio PDF, .docx, .xlsx, .csv, .ofx, .txt, .md, .json e .xml."),
                format!("No sé leer archivos .{other}. Leo PDF, .docx, .xlsx, .csv, .ofx, .txt, .md, .json y .xml.")
            ));
        }
    };
    let chars = text.chars().count();
    let truncated = clip_chars(&mut text, TEXT_CAP);
    let mut out = json!({
        "arquivo": tidy(&path),
        "tipo": kind,
        "tamanho_kb": meta.len().div_ceil(1024),
        "modificado": meta.modified().map(ymd).ok(),
        "caracteres": chars,
        "truncado": truncated,
        "texto": text,
    });
    if let Some(mut t) = totals {
        t["observacao"] = json!(tr!(
            "Calculated by OpenDoo over every row of the file, not just the ones in the text (which may arrive cut off). Use these numbers instead of adding by hand; ready-made total or balance rows are left out of the sum so they aren't counted twice.",
            "Calculado pelo OpenDoo sobre todas as linhas do arquivo, não só as do texto (que pode chegar cortado). Use estes números em vez de somar à mão; linhas de total ou saldo já prontas ficam fora da soma para não contar duas vezes.",
            "Calculado por OpenDoo sobre todas las filas del archivo, no solo las del texto (que puede llegar cortado). Usa estos números en lugar de sumar a mano; las filas de total o saldo ya hechas quedan fuera de la suma para no contarlas dos veces."
        ));
        extra.insert("totais".into(), t);
    }
    if let Value::Object(map) = &mut out {
        map.extend(extra);
        if truncated {
            map.insert(
                "observacao".into(),
                json!(tr!(
                    format!("Text cut at the first {TEXT_CAP} characters of {chars}."),
                    format!("Texto cortado nos primeiros {TEXT_CAP} caracteres de {chars}."),
                    format!("Texto cortado en los primeros {TEXT_CAP} caracteres de {chars}.")
                )),
            );
        }
        if let Some(note) = note {
            map.insert("observacao".into(), json!(note));
        }
    }
    Ok(out)
}

/// O texto de um arquivo em UTF-8 (com ou sem BOM), UTF-16 com BOM, ou Windows-1252, que é como o Excel e os
/// bancos brasileiros costumam salvar CSV e OFX.
pub fn decode_text(bytes: &[u8]) -> (String, &'static str) {
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        return (String::from_utf8_lossy(rest).into_owned(), "UTF-8");
    }
    let utf16 = |rest: &[u8], le: bool| {
        let units: Vec<u16> = rest.as_chunks::<2>().0.iter().map(|&c| if le { u16::from_le_bytes(c) } else { u16::from_be_bytes(c) }).collect();
        String::from_utf16_lossy(&units)
    };
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return (utf16(rest, true), "UTF-16");
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return (utf16(rest, false), "UTF-16");
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => (text.to_owned(), "UTF-8"),
        // Cortado no meio de um caractere (lemos só o começo do arquivo): continua sendo UTF-8.
        Err(e) if e.error_len().is_none() => (String::from_utf8_lossy(&bytes[..e.valid_up_to()]).into_owned(), "UTF-8"),
        Err(_) => (bytes.iter().map(|&b| cp1252(b)).collect(), "Windows-1252"),
    }
}

fn cp1252(b: u8) -> char {
    const HIGH: [char; 32] = [
        '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8D}', 'Ž', '\u{8F}', '\u{90}', '‘', '’', '“', '”', '•', '–', '—', '˜', '™',
        'š', '›', 'œ', '\u{9D}', 'ž', 'Ÿ',
    ];
    match b {
        0x80..=0x9F => HIGH[(b - 0x80) as usize],
        _ => b as char,
    }
}

struct PdfText {
    text: String,
    pages: usize,
    read: usize,
    /// Por que a leitura parou antes do fim, se parou.
    stop: Option<String>,
}

/// O texto de um PDF, página por página, com teto de páginas, de texto e de tempo. A leitura roda numa thread à
/// parte: leitores de PDF caem ou entram em laço com arquivos estranhos, e um PDF ruim não pode derrubar nem travar
/// o MCP. Se passar do prazo, a thread é abandonada (não dá para matá-la) e a ferramenta responde mesmo assim.
fn pdf_text(bytes: Vec<u8>) -> Result<PdfText, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let deadline = Instant::now() + PDF_BUDGET;
        let _ = tx.send(std::panic::catch_unwind(|| pdf_pages(&bytes, deadline)));
    });
    match rx.recv_timeout(PDF_BUDGET + Duration::from_secs(5)) {
        Ok(Ok(result)) => result,
        Ok(Err(_)) => Err(tr!(
            "The PDF reader failed on this file (a format it doesn't understand). Try opening it and saving it again as PDF.",
            "O leitor de PDF falhou neste arquivo (formato que ele não entende). Tente abrir e salvar de novo como PDF.",
            "El lector de PDF falló con este archivo (un formato que no entiende). Intenta abrirlo y guardarlo de nuevo como PDF."
        )
        .into()),
        Err(_) => {
            let secs = PDF_BUDGET.as_secs() + 5;
            Err(tr!(
                format!("This PDF took too long to read (more than {secs} seconds) and I gave up on it."),
                format!("Este PDF demorou demais para ler (mais de {secs} segundos) e desisti dele."),
                format!("Este PDF tardó demasiado en leerse (más de {secs} segundos) y lo dejé.")
            ))
        }
    }
}

fn pdf_pages(bytes: &[u8], deadline: Instant) -> Result<PdfText, String> {
    let mut doc = pdf_extract::Document::load_mem(bytes).map_err(|e| unreadable_pdf(&e))?;
    if doc.is_encrypted() && doc.decrypt("").is_err() {
        return Err(tr!(
            "This PDF is password-protected: I can't read the text.",
            "Este PDF é protegido por senha: não consigo ler o texto.",
            "Este PDF está protegido con contraseña: no puedo leer el texto."
        )
        .into());
    }
    let pages = doc.get_pages();
    let mut raw = String::new();
    let mut read = 0;
    let mut stop = None;
    let mut first_error = None;
    for &number in pages.keys() {
        if read >= PDF_PAGES {
            let total = pages.len();
            stop = Some(tr!(
                format!("I read only the first {PDF_PAGES} pages of {total}."),
                format!("Li só as primeiras {PDF_PAGES} páginas de {total}."),
                format!("Leí solo las primeras {PDF_PAGES} páginas de {total}.")
            ));
            break;
        }
        if Instant::now() > deadline {
            let (total, secs) = (pages.len(), PDF_BUDGET.as_secs());
            stop = Some(tr!(
                format!("I read {read} of {total} pages: the rest went past the {secs}-second time limit."),
                format!("Li {read} de {total} páginas: o resto passou do tempo limite de {secs} segundos."),
                format!("Leí {read} de {total} páginas: el resto superó el tiempo límite de {secs} segundos.")
            ));
            break;
        }
        if raw.len() > TEXT_CAP * 4 {
            let total = pages.len();
            stop = Some(tr!(
                format!("The text went past the limit on page {read} of {total}; the rest wasn't read."),
                format!("O texto passou do limite na página {read} de {total}; o resto não foi lido."),
                format!("El texto superó el límite en la página {read} de {total}; el resto no se leyó.")
            ));
            break;
        }
        let mut page = String::new();
        let done = pdf_extract::output_doc_page(&doc, &mut pdf_extract::PlainTextOutput::new(&mut page), number);
        read += 1;
        match done {
            Ok(()) => raw.push_str(&page),
            Err(e) => {
                first_error.get_or_insert_with(|| e.to_string());
            }
        }
    }
    if raw.trim().is_empty()
        && let Some(e) = first_error
    {
        return Err(unreadable_pdf(&e));
    }
    let mut text = String::with_capacity(raw.len());
    let mut blank = 0;
    for line in raw.lines() {
        let line = line.trim_end();
        blank = if line.trim().is_empty() { blank + 1 } else { 0 };
        if blank <= 1 {
            text.push_str(line);
            text.push('\n');
        }
    }
    Ok(PdfText { text: text.trim().to_owned(), pages: pages.len(), read, stop })
}

fn unreadable_pdf(e: &dyn std::fmt::Display) -> String {
    tr!(format!("Couldn't read this PDF: {e}"), format!("Não consegui ler este PDF: {e}"), format!("No pude leer este PDF: {e}"))
}

// ---------- XML mínimo para .docx e .xlsx ----------

#[derive(Debug, PartialEq)]
enum Tok<'a> {
    Open { name: &'a str, attrs: &'a str, empty: bool },
    Close(&'a str),
    Text(&'a str),
}

/// Percorre um XML em pedaços: tags e texto entre elas. Comentários, instruções e DOCTYPE ficam de fora; CDATA vira
/// texto. Basta para os arquivos que o Office grava, que não têm nada exótico.
struct Xml<'a> {
    rest: &'a str,
}

impl<'a> Iterator for Xml<'a> {
    type Item = Tok<'a>;

    fn next(&mut self) -> Option<Tok<'a>> {
        loop {
            if self.rest.is_empty() {
                return None;
            }
            if !self.rest.starts_with('<') {
                let end = self.rest.find('<').unwrap_or(self.rest.len());
                let (text, rest) = self.rest.split_at(end);
                self.rest = rest;
                return Some(Tok::Text(text));
            }
            if let Some(cdata) = self.rest.strip_prefix("<![CDATA[") {
                let end = cdata.find("]]>").unwrap_or(cdata.len());
                self.rest = cdata.get(end + 3..).unwrap_or("");
                return Some(Tok::Text(&cdata[..end]));
            }
            let skip_to = if self.rest.starts_with("<!--") {
                Some("-->")
            } else if self.rest.starts_with("<?") {
                Some("?>")
            } else if self.rest.starts_with("<!") {
                Some(">")
            } else {
                None
            };
            if let Some(close) = skip_to {
                let end = self.rest.find(close).map(|i| i + close.len()).unwrap_or(self.rest.len());
                self.rest = &self.rest[end..];
                continue;
            }
            let end = self.rest.find('>')?;
            let inner = &self.rest[1..end];
            self.rest = &self.rest[end + 1..];
            if let Some(name) = inner.strip_prefix('/') {
                return Some(Tok::Close(name.trim()));
            }
            let empty = inner.ends_with('/');
            let inner = inner.trim_end_matches('/');
            let split = inner.find(|c: char| c.is_whitespace()).unwrap_or(inner.len());
            return Some(Tok::Open { name: &inner[..split], attrs: &inner[split..], empty });
        }
    }
}

fn xml(text: &str) -> Xml<'_> {
    Xml { rest: text }
}

/// O valor de um atributo (`r:id="rId1"`), já sem as entidades.
fn attr(attrs: &str, key: &str) -> Option<String> {
    let mut rest = attrs;
    while let Some(eq) = rest.find('=') {
        let name = rest[..eq].trim();
        let after = rest[eq + 1..].trim_start();
        let quote = after.chars().next()?;
        if quote != '"' && quote != '\'' {
            return None;
        }
        let close = after[1..].find(quote)?;
        if name == key {
            return Some(unescape(&after[1..1 + close]));
        }
        rest = &after[close + 2..];
    }
    None
}

fn unescape(text: &str) -> String {
    if !text.contains('&') {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        rest = &rest[amp..];
        let Some(semi) = rest.find(';').filter(|&s| s <= 10) else {
            out.push('&');
            rest = &rest[1..];
            continue;
        };
        let entity = &rest[1..semi];
        let decoded = match entity {
            "lt" => Some('<'),
            "gt" => Some('>'),
            "amp" => Some('&'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ => entity
                .strip_prefix("#x")
                .or_else(|| entity.strip_prefix("#X"))
                .and_then(|h| u32::from_str_radix(h, 16).ok())
                .or_else(|| entity.strip_prefix('#').and_then(|d| d.parse().ok()))
                .and_then(char::from_u32),
        };
        match decoded {
            Some(c) => {
                out.push(c);
                rest = &rest[semi + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// O nome sem o prefixo do namespace (`w:p` → `p`).
fn local(name: &str) -> &str {
    name.rsplit(':').next().unwrap_or(name)
}

/// Um arquivo de dentro do .docx/.xlsx (que são zips), com teto de tamanho contra zip-bomba.
fn zip_entry(archive: &mut zip::ZipArchive<Cursor<&[u8]>>, name: &str) -> Option<String> {
    let entry = archive.by_name(name).ok()?;
    let mut text = String::new();
    entry.take(64 * 1024 * 1024).read_to_string(&mut text).ok()?;
    Some(text)
}

fn open_zip(bytes: &[u8]) -> Result<zip::ZipArchive<Cursor<&[u8]>>, String> {
    zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| {
        tr!(
            "The file is damaged or isn't an Office file (it didn't open as .docx/.xlsx).",
            "O arquivo está corrompido ou não é do Office (não abriu como .docx/.xlsx).",
            "El archivo está dañado o no es de Office (no se abrió como .docx/.xlsx)."
        )
        .to_owned()
    })
}

/// O texto de um .docx: um parágrafo por linha; nas tabelas, células separadas por tabulação.
pub fn docx_text(bytes: &[u8]) -> Result<String, String> {
    let mut archive = open_zip(bytes)?;
    let doc = zip_entry(&mut archive, "word/document.xml").ok_or(tr!(
        "Couldn't find the text inside this .docx.",
        "Não achei o texto dentro deste .docx.",
        "No encontré el texto dentro de este .docx."
    ))?;
    Ok(docx_xml_text(&doc))
}

fn docx_xml_text(doc: &str) -> String {
    let mut out = String::new();
    let mut in_text = false;
    let mut cells = 0usize;
    for tok in xml(doc) {
        match tok {
            Tok::Open { name, empty, .. } => match local(name) {
                "t" if !empty => in_text = true,
                "tab" => out.push('\t'),
                "br" | "cr" => out.push('\n'),
                "tc" if !empty => cells += 1,
                _ => {}
            },
            Tok::Close(name) => match local(name) {
                "t" => in_text = false,
                "p" => out.push(if cells > 0 { ' ' } else { '\n' }),
                "tc" => {
                    cells = cells.saturating_sub(1);
                    let trimmed = out.trim_end_matches(' ').len();
                    out.truncate(trimmed);
                    out.push('\t');
                }
                "tr" => {
                    let trimmed = out.trim_end_matches('\t').len();
                    out.truncate(trimmed);
                    out.push('\n');
                }
                _ => {}
            },
            Tok::Text(text) if in_text => out.push_str(&unescape(text)),
            Tok::Text(_) => {}
        }
    }
    out.trim().to_owned()
}

#[derive(Debug)]
pub struct Book {
    pub sheets: Vec<String>,
    pub text: String,
    pub rows: usize,
    pub cut: bool,
    /// Passou do teto de células ou dos limites do Excel: o resto não foi lido.
    pub too_big: bool,
    /// As somas de cada planilha que tem colunas numéricas (ver totals.rs).
    pub tables: Vec<Value>,
}

/// "BC12" → coluna 54 (contando do zero). `None` fora dos limites do Excel (até XFD, linha até 1048576).
fn column(cell_ref: &str) -> Option<usize> {
    let letters: String = cell_ref.chars().take_while(|c| c.is_ascii_alphabetic()).collect();
    if letters.is_empty() || letters.len() > 3 {
        return None;
    }
    let row = &cell_ref[letters.len()..];
    if !row.is_empty() && row.parse::<usize>().ok().is_none_or(|r| r == 0 || r > MAX_ROWS) {
        return None;
    }
    let col = letters.chars().fold(0usize, |acc, c| acc * 26 + (c.to_ascii_uppercase() as usize - 'A' as usize + 1)) - 1;
    (col < MAX_COLUMNS).then_some(col)
}

fn shared_strings(xml_text: &str) -> Vec<String> {
    let mut out = vec![];
    let mut current: Option<String> = None;
    let mut in_text = false;
    // O texto fonético (rPh, usado em japonês) repete a palavra: fica de fora.
    let mut phonetic = false;
    for tok in xml(xml_text) {
        match tok {
            Tok::Open { name, empty, .. } => match local(name) {
                "si" if empty => out.push(String::new()),
                "si" => current = Some(String::new()),
                "t" if !empty => in_text = true,
                "rPh" if !empty => phonetic = true,
                _ => {}
            },
            Tok::Close(name) => match local(name) {
                "si" => out.push(current.take().unwrap_or_default()),
                "t" => in_text = false,
                "rPh" => phonetic = false,
                _ => {}
            },
            Tok::Text(text) if in_text && !phonetic => {
                if let Some(c) = current.as_mut() {
                    c.push_str(&unescape(text));
                }
            }
            Tok::Text(_) => {}
        }
    }
    out
}

/// Uma planilha lida: as primeiras linhas, para o texto, e as somas de todas.
struct Sheet {
    rows: Vec<Vec<String>>,
    /// Há mais linhas que as mostradas.
    more: bool,
    /// Parou por passar do teto de células ou dos limites do Excel.
    too_big: bool,
    table: totals::Table,
}

/// As linhas de uma planilha, cada uma como colunas (vazias onde não há célula). Guarda só as `max_rows`
/// primeiras, mas passa todas pelas somas. `cells_left` é o que sobra do teto de células do arquivo inteiro.
fn sheet_rows(xml_text: &str, shared: &[String], max_rows: usize, cells_left: &mut usize) -> Sheet {
    let mut out = Sheet { rows: vec![], more: false, too_big: false, table: totals::Table::default() };
    let mut row: Vec<String> = vec![];
    let mut cell: Option<(usize, String, String)> = None; // (coluna, tipo, valor)
    let mut capture = false;
    let mut seen_rows = 0usize;
    for tok in xml(xml_text) {
        match tok {
            Tok::Open { name, attrs, empty } => match local(name) {
                "row" => {
                    row = vec![];
                    if empty {
                        continue;
                    }
                    seen_rows += 1;
                    if seen_rows > MAX_ROWS {
                        out.too_big = true;
                        return out;
                    }
                }
                "c" => {
                    if *cells_left == 0 {
                        out.too_big = true;
                        return out;
                    }
                    *cells_left -= 1;
                    // Uma referência inválida (`ZZZZZZZZZZZ1`) fica de fora em vez de virar uma linha gigante.
                    let col = match attr(attrs, "r") {
                        Some(r) => column(&r),
                        None => Some(row.len()).filter(|c| *c < MAX_COLUMNS),
                    };
                    let kind = attr(attrs, "t").unwrap_or_default();
                    if let Some(col) = col
                        && !empty
                    {
                        cell = Some((col, kind, String::new()));
                    }
                }
                "v" | "t" if !empty && cell.is_some() => capture = true,
                _ => {}
            },
            Tok::Close(name) => match local(name) {
                "v" | "t" => capture = false,
                "c" => {
                    if let Some((col, kind, raw)) = cell.take() {
                        let value = match kind.as_str() {
                            "s" => raw.trim().parse::<usize>().ok().and_then(|i| shared.get(i)).cloned().unwrap_or_default(),
                            "b" if raw.trim() == "1" => tr!("TRUE", "VERDADEIRO", "VERDADERO").to_owned(),
                            "b" => tr!("FALSE", "FALSO", "FALSO").to_owned(),
                            _ => raw,
                        };
                        let value = value.replace(['\t', '\r', '\n'], " ");
                        if row.len() <= col {
                            row.resize(col + 1, String::new());
                        }
                        row[col] = value;
                    }
                }
                "row" => {
                    while row.last().is_some_and(|c| c.is_empty()) {
                        row.pop();
                    }
                    if !row.is_empty() {
                        out.table.feed(&row);
                        if out.rows.len() < max_rows {
                            out.rows.push(std::mem::take(&mut row));
                        } else {
                            out.more = true;
                        }
                    }
                }
                _ => {}
            },
            Tok::Text(text) if capture => {
                if let Some((_, _, value)) = cell.as_mut() {
                    value.push_str(&unescape(text));
                }
            }
            Tok::Text(_) => {}
        }
    }
    out
}

/// As planilhas de um .xlsx em texto separado por tabulação. Sem `only`, todas (até o teto de texto).
pub fn xlsx_read(bytes: &[u8], only: Option<&str>, max_rows: usize) -> Result<Book, String> {
    let mut archive = open_zip(bytes)?;
    let shared = zip_entry(&mut archive, "xl/sharedStrings.xml").map(|x| shared_strings(&x)).unwrap_or_default();
    let workbook = zip_entry(&mut archive, "xl/workbook.xml").ok_or(tr!(
        "Couldn't find the sheets inside this .xlsx.",
        "Não achei as planilhas dentro deste .xlsx.",
        "No encontré las hojas dentro de este .xlsx."
    ))?;
    let rels = zip_entry(&mut archive, "xl/_rels/workbook.xml.rels").unwrap_or_default();
    let targets: HashMap<String, String> = xml(&rels)
        .filter_map(|t| match t {
            Tok::Open { name, attrs, .. } if local(name) == "Relationship" => Some((attr(attrs, "Id")?, attr(attrs, "Target")?)),
            _ => None,
        })
        .collect();
    let sheets: Vec<(String, String)> = xml(&workbook)
        .filter_map(|t| match t {
            Tok::Open { name, attrs, .. } if local(name) == "sheet" => {
                let target = targets.get(&attr(attrs, "r:id")?)?;
                let path = match target.strip_prefix('/') {
                    Some(abs) => abs.to_owned(),
                    None => format!("xl/{target}"),
                };
                Some((attr(attrs, "name")?, path))
            }
            _ => None,
        })
        .collect();
    let names: Vec<String> = sheets.iter().map(|s| s.0.clone()).collect();
    let chosen: Vec<&(String, String)> = match only {
        Some(want) => {
            let found = sheets.iter().find(|s| s.0 == want).or_else(|| sheets.iter().find(|s| s.0.eq_ignore_ascii_case(want)));
            vec![found.ok_or_else(|| {
                let names = names.join(", ");
                tr!(
                    format!("Couldn't find the sheet \"{want}\". The ones that exist: {names}."),
                    format!("Não achei a planilha \"{want}\". As que existem: {names}."),
                    format!("No encontré la hoja \"{want}\". Las que existen: {names}.")
                )
            })?]
        }
        None => sheets.iter().collect(),
    };
    let mut text = String::new();
    let mut total = 0;
    let mut cut = false;
    let mut too_big = false;
    let mut tables = vec![];
    let mut cells_left = MAX_CELLS;
    // Todas as planilhas passam pelas somas; o texto para quando passa do teto.
    for (name, path) in chosen {
        if too_big {
            break;
        }
        let Some(data) = zip_entry(&mut archive, path) else { continue };
        let sheet = sheet_rows(&data, &shared, max_rows, &mut cells_left);
        too_big |= sheet.too_big;
        tables.extend(sheet.table.to_json(Some(name.as_str())));
        if text.len() > TEXT_CAP {
            cut = true;
            continue;
        }
        cut |= sheet.more;
        total += sheet.rows.len();
        text.push_str(&tr!(format!("## Sheet: {name}\n"), format!("## Planilha: {name}\n"), format!("## Hoja: {name}\n")));
        for row in sheet.rows {
            text.push_str(&row.join("\t"));
            text.push('\n');
        }
        text.push('\n');
    }
    Ok(Book { sheets: names, text: text.trim_end().to_owned(), rows: total, cut, too_big, tables })
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;

    fn zip_of(files: &[(&str, &str)]) -> Vec<u8> {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut w = zip::ZipWriter::new(&mut buf);
            for (name, body) in files {
                w.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
                w.write_all(body.as_bytes()).unwrap();
            }
            w.finish().unwrap();
        }
        buf.into_inner()
    }

    #[test]
    fn reads_docx_paragraphs_and_tables() {
        let doc = r#"<?xml version="1.0"?><w:document xmlns:w="x"><w:body>
            <w:p><w:r><w:t>Olá,</w:t></w:r><w:r><w:t xml:space="preserve"> mundo &amp; cia</w:t></w:r></w:p>
            <w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r></w:p>
            <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Nome</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Valor</w:t></w:r></w:p></w:tc></w:tr>
            <w:tr><w:tc><w:p><w:r><w:t>Luz</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>R$ 120,50</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
            <w:p/></w:body></w:document>"#;
        let bytes = zip_of(&[("word/document.xml", doc)]);
        assert_eq!(docx_text(&bytes).unwrap(), "Olá, mundo & cia\nA\tB\nNome\tValor\nLuz\tR$ 120,50");
        assert!(docx_text(b"isto nao e zip").is_err());
    }

    #[test]
    fn reads_xlsx_sheets() {
        let workbook =
            r#"<workbook xmlns:r="r"><sheets><sheet name="Gastos" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets></workbook>"#;
        let rels = r#"<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>"#;
        let shared = r#"<sst><si><t>Conta</t></si><si><r><t>Valor</t></r><r><t xml:space="preserve"> (R$)</t></r></si><si><t>Água</t></si></sst>"#;
        let sheet1 = r#"<worksheet><sheetData>
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
            <row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>89.9</v></c></row>
            <row r="3"><c r="A3" t="inlineStr"><is><t>Pago?</t></is></c><c r="B3" t="b"><v>1</v></c></row>
            </sheetData></worksheet>"#;
        let sheet2 = r#"<worksheet><sheetData><row r="1"><c r="B1"><v>42</v></c></row></sheetData></worksheet>"#;
        let bytes = zip_of(&[
            ("xl/workbook.xml", workbook),
            ("xl/_rels/workbook.xml.rels", rels),
            ("xl/sharedStrings.xml", shared),
            ("xl/worksheets/sheet1.xml", sheet1),
            ("xl/worksheets/sheet2.xml", sheet2),
        ]);
        let book = xlsx_read(&bytes, None, 100).unwrap();
        assert_eq!(book.sheets, ["Gastos", "Resumo"]);
        assert_eq!(book.text, "## Sheet: Gastos\nConta\tValor (R$)\nÁgua\t\t89.9\nPago?\tTRUE\n\n## Sheet: Resumo\n\t42");
        assert_eq!(book.rows, 4);
        let one = xlsx_read(&bytes, Some("resumo"), 100).unwrap();
        assert_eq!(one.text, "## Sheet: Resumo\n\t42");
        let cut = xlsx_read(&bytes, Some("Gastos"), 2).unwrap();
        assert!(cut.cut && cut.rows == 2);
        assert!(xlsx_read(&bytes, Some("Nada"), 10).unwrap_err().contains("Gastos, Resumo"));
        // As somas cobrem as linhas que o texto não mostrou.
        assert_eq!(cut.tables[0]["colunas"][0]["soma"], 89.9, "{:?}", cut.tables);
    }

    #[test]
    fn excel_limits() {
        assert_eq!(column("XFD1048576"), Some(16_383));
        assert_eq!(column("XFE1"), None);
        assert_eq!(column("ZZZZZZZZZZZ1"), None);
        assert_eq!(column("A1048577"), None);
        assert_eq!(column("A0"), None);
        assert_eq!(column("B"), Some(1));
        // Uma referência absurda não reserva memória nem derruba nada: a célula fica de fora.
        let evil = r#"<worksheet><sheetData><row r="1"><c r="ZZZZZZZZZZZ1"><v>1</v></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>"#;
        let mut cells = MAX_CELLS;
        let sheet = sheet_rows(evil, &[], 10, &mut cells);
        assert_eq!(sheet.rows, [vec![String::new(), "2".into()]]);
        // O teto de células para a leitura e avisa.
        let many = format!(
            "<worksheet><sheetData>{}</sheetData></worksheet>",
            (1..=50).map(|r| format!(r#"<row r="{r}"><c r="A{r}"><v>{r}</v></c></row>"#)).collect::<String>()
        );
        let mut cells = 10;
        let sheet = sheet_rows(&many, &[], 100, &mut cells);
        assert!(sheet.too_big);
        assert_eq!(sheet.rows.len(), 10);
    }

    #[test]
    fn decodes_bank_csv() {
        let latin = b"Data;Descri\xe7\xe3o;Valor\n01/12;P\xe3o;-5,00\n";
        let (text, enc) = decode_text(latin);
        assert_eq!(enc, "Windows-1252");
        assert!(text.contains("Descrição") && text.contains("Pão"));
        let (text, enc) = decode_text("\u{FEFF}Descrição".as_bytes());
        assert_eq!((text.as_str(), enc), ("Descrição", "UTF-8"));
        assert_eq!(decode_text(&[0xFF, 0xFE, b'o', 0, b'i', 0]).0, "oi");
        // UTF-8 cortado no meio do "ç".
        let cut = &"ação".as_bytes()[..2];
        assert_eq!(decode_text(cut).1, "UTF-8");
        assert_eq!(decode_text(b"\x80 \x93ok\x94").0, "€ “ok”");
    }

    #[test]
    fn xml_helpers() {
        assert_eq!(unescape("a &lt;b&gt; &#233; &#xE9; &amp;amp; & solto"), "a <b> é é &amp; & solto");
        assert_eq!(attr(r#" r="A1" t='s' s="3""#, "t").as_deref(), Some("s"));
        assert_eq!(attr(r#" name="P&amp;L" r:id="rId9""#, "r:id").as_deref(), Some("rId9"));
        assert_eq!(attr(r#" name="P&amp;L""#, "name").as_deref(), Some("P&L"));
        assert_eq!(column("A1"), Some(0));
        assert_eq!(column("BC12"), Some(54));
        let toks: Vec<Tok> = xml("<!-- x --><a b='1'><![CDATA[<cru>]]></a><c/>").collect();
        assert_eq!(
            toks,
            [Tok::Open { name: "a", attrs: " b='1'", empty: false }, Tok::Text("<cru>"), Tok::Close("a"), Tok::Open { name: "c", attrs: "", empty: true }]
        );
    }
}
