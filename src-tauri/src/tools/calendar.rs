//! Lembretes: um arquivo .ics (o formato que todo app de calendário importa) salvo em Documentos\OpenDoo\Lembretes
//! e aberto no app de calendário padrão, onde a pessoa confirma.

use std::{
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::{Value, json};

use super::{arg_str, civil_from_days, tidy, user_folder};

pub struct Reminder<'a> {
    pub title: &'a str,
    pub date: (i64, u32, u32),
    pub time: Option<(u32, u32)>,
    pub repeat: Option<&'a str>,
    pub notice_days: Option<u32>,
    pub description: Option<&'a str>,
}

fn days_in_month(y: i64, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        _ if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 => 29,
        _ => 28,
    }
}

pub fn parse_date(text: &str) -> Option<(i64, u32, u32)> {
    let mut parts = text.trim().split('-');
    let (y, m, d): (i64, u32, u32) = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
    (parts.next().is_none() && (1900..=2200).contains(&y) && (1..=12).contains(&m) && d >= 1 && d <= days_in_month(y, m)).then_some((y, m, d))
}

pub fn parse_time(text: &str) -> Option<(u32, u32)> {
    let (h, m) = text.trim().split_once(':')?;
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    (h < 24 && m < 60).then_some((h, m))
}

/// Texto de propriedade do iCalendar (RFC 5545 §3.3.11): barra, ponto e vírgula, vírgula e quebras de linha escapados.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            ';' => out.push_str("\\;"),
            ',' => out.push_str("\\,"),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

/// Linhas de no máximo 75 bytes; a continuação começa com um espaço (RFC 5545 §3.1). Corta só entre caracteres.
pub fn fold(line: &str) -> String {
    let mut out = String::new();
    let mut width = 0;
    for c in line.chars() {
        let len = c.len_utf8();
        if width + len > 75 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += len;
    }
    out
}

fn utc_stamp(now: SystemTime) -> String {
    let secs = now.duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    let rest = secs.rem_euclid(86_400);
    format!("{y:04}{m:02}{d:02}T{:02}{:02}{:02}Z", rest / 3600, rest % 3600 / 60, rest % 60)
}

/// O .ics inteiro, com CRLF. Horário "flutuante" (sem fuso): vale a hora local de quem abrir, que é o que se quer
/// para "pagar o boleto às 9h".
pub fn ics(r: &Reminder, uid: &str, now: SystemTime) -> String {
    let (y, m, d) = r.date;
    let mut lines = vec![
        "BEGIN:VCALENDAR".to_owned(),
        "VERSION:2.0".into(),
        "PRODID:-//OpenDoo//Lembretes//PT-BR".into(),
        "CALSCALE:GREGORIAN".into(),
        "METHOD:PUBLISH".into(),
        "BEGIN:VEVENT".into(),
        format!("UID:{uid}"),
        format!("DTSTAMP:{}", utc_stamp(now)),
    ];
    match r.time {
        Some((h, min)) => {
            lines.push(format!("DTSTART:{y:04}{m:02}{d:02}T{h:02}{min:02}00"));
            lines.push("DURATION:PT30M".into());
        }
        None => {
            lines.push(format!("DTSTART;VALUE=DATE:{y:04}{m:02}{d:02}"));
            lines.push("DURATION:P1D".into());
        }
    }
    lines.push(format!("SUMMARY:{}", escape(r.title)));
    if let Some(desc) = r.description {
        lines.push(format!("DESCRIPTION:{}", escape(desc)));
    }
    if let Some(freq) = r.repeat.and_then(|rep| match rep {
        "semanal" => Some("WEEKLY"),
        "mensal" => Some("MONTHLY"),
        "anual" => Some("YEARLY"),
        _ => None,
    }) {
        lines.push(format!("RRULE:FREQ={freq}"));
    }
    lines.push("TRANSP:TRANSPARENT".into());
    let alarm = |trigger: String| {
        ["BEGIN:VALARM".to_owned(), "ACTION:DISPLAY".into(), format!("DESCRIPTION:{}", escape(r.title)), format!("TRIGGER:{trigger}"), "END:VALARM".into()]
    };
    // Sem hora, o começo de um dia inteiro é meia-noite: os avisos vão para as 9h (do dia, e dos dias antes).
    lines.extend(alarm(if r.time.is_some() { "PT0M".into() } else { "PT9H".into() }));
    if let Some(days) = r.notice_days.filter(|d| *d > 0) {
        lines.extend(alarm(if r.time.is_some() { format!("-P{days}D") } else { format!("-PT{}H", days * 24 - 9) }));
    }
    lines.extend(["END:VEVENT".to_owned(), "END:VCALENDAR".into()]);
    lines.iter().map(|l| fold(l)).collect::<Vec<_>>().join("\r\n") + "\r\n"
}

/// Um nome de arquivo legível: "2026-12-10-pagar-o-boleto".
pub fn slug(date: (i64, u32, u32), title: &str) -> String {
    let plain: String = title
        .to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c if c.is_ascii_alphanumeric() => c,
            _ => '-',
        })
        .collect();
    let words: Vec<&str> = plain.split('-').filter(|w| !w.is_empty()).collect();
    let mut name = words.join("-");
    name.truncate(50);
    let name = name.trim_end_matches('-');
    let (y, m, d) = date;
    if name.is_empty() { format!("{y:04}-{m:02}-{d:02}-lembrete") } else { format!("{y:04}-{m:02}-{d:02}-{name}") }
}

/// O app que abre arquivos .ics, pelo nome que o Windows mostra (Outlook, Calendário...), ou `None` se nenhum está
/// associado: aí o Windows só perguntaria "Como você deseja abrir este arquivo?".
#[cfg(windows)]
fn ics_app() -> Option<String> {
    use windows::{
        Win32::UI::Shell::{ASSOCF_INIT_IGNOREUNKNOWN, ASSOCSTR_FRIENDLYAPPNAME, AssocQueryStringW},
        core::{PCWSTR, PWSTR, w},
    };
    let mut buf = [0u16; 512];
    let mut len = buf.len() as u32;
    let hr =
        unsafe { AssocQueryStringW(ASSOCF_INIT_IGNOREUNKNOWN, ASSOCSTR_FRIENDLYAPPNAME, w!(".ics"), PCWSTR::null(), Some(PWSTR(buf.as_mut_ptr())), &mut len) };
    if hr.is_err() {
        return None;
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(String::from_utf16_lossy(&buf[..end]).trim().to_owned()).filter(|s| !s.is_empty())
}

/// Pede ao Windows para abrir o lembrete no app de calendário. Devolve o nome do app, ou por que não abriu.
fn open(path: &std::path::Path) -> Result<String, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let app = ics_app().ok_or(tr!(
            "no calendar app is set up to open .ics files on this computer",
            "nenhum app de calendário está configurado para abrir arquivos .ics neste computador",
            "ninguna app de calendario está configurada para abrir archivos .ics en esta computadora"
        ))?;
        std::process::Command::new(super::windows_exe("explorer.exe")).arg(path).creation_flags(crate::process::NO_WINDOW).spawn().map_err(|e| {
            tr!(format!("Windows didn't open the file: {e}"), format!("o Windows não abriu o arquivo: {e}"), format!("Windows no abrió el archivo: {e}"))
        })?;
        Ok(app)
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err(tr!("only available on Windows in this version", "disponível só no Windows nesta versão", "disponible solo en Windows en esta versión").into())
    }
}

pub fn reminder(args: &Value) -> Result<Value, String> {
    let title = arg_str(args, "titulo")?;
    if title.chars().count() > 200 {
        return Err(tr!("The title is longer than 200 characters.", "O título passou de 200 caracteres.", "El título supera los 200 caracteres.").into());
    }
    let date = parse_date(arg_str(args, "data")?).ok_or(tr!(
        "The date must be in the YYYY-MM-DD format and exist on the calendar (e.g. 2026-12-10).",
        "A data precisa estar no formato AAAA-MM-DD e existir no calendário (ex.: 2026-12-10).",
        "La fecha debe estar en el formato AAAA-MM-DD y existir en el calendario (ej.: 2026-12-10)."
    ))?;
    let time = match args["hora"].as_str().map(str::trim).filter(|s| !s.is_empty()) {
        Some(t) => Some(parse_time(t).ok_or(tr!(
            "The time must be in the HH:MM format (e.g. 09:30).",
            "A hora precisa estar no formato HH:MM (ex.: 09:30).",
            "La hora debe estar en el formato HH:MM (ej.: 09:30)."
        ))?),
        None => None,
    };
    let repeat = match args["repetir"].as_str().map(str::trim).filter(|s| !s.is_empty()) {
        Some(r @ ("semanal" | "mensal" | "anual")) => Some(r),
        Some(other) => {
            return Err(tr!(
                format!("\"repetir\" accepts semanal, mensal or anual, not \"{other}\"."),
                format!("\"repetir\" aceita semanal, mensal ou anual, não \"{other}\"."),
                format!("\"repetir\" acepta semanal, mensal o anual, no \"{other}\".")
            ));
        }
        None => None,
    };
    let notice_days = match &args["aviso_dias"] {
        Value::Null => None,
        v => Some(v.as_u64().filter(|d| *d <= 365).ok_or(tr!(
            "\"aviso_dias\" is a number from 0 to 365.",
            "\"aviso_dias\" é um número de 0 a 365.",
            "\"aviso_dias\" es un número de 0 a 365."
        ))? as u32),
    };
    let description = args["descricao"].as_str().map(str::trim).filter(|s| !s.is_empty());
    if description.is_some_and(|d| d.chars().count() > 2000) {
        return Err(tr!(
            "The description is longer than 2000 characters.",
            "A descrição passou de 2000 caracteres.",
            "La descripción supera los 2000 caracteres."
        )
        .into());
    }
    let reminder = Reminder { title, date, time, repeat, notice_days, description };

    let folder: PathBuf = user_folder("Documents").join("OpenDoo").join("Lembretes");
    std::fs::create_dir_all(&folder).map_err(|e| {
        let folder = tidy(&folder);
        tr!(format!("Couldn't create {folder}: {e}"), format!("Não consegui criar {folder}: {e}"), format!("No pude crear {folder}: {e}"))
    })?;
    let base = slug(date, title);
    let path = std::iter::once(folder.join(format!("{base}.ics")))
        .chain((2..1000).map(|n| folder.join(format!("{base}-{n}.ics"))))
        .find(|p| !p.exists())
        .ok_or(tr!(
            "There are already too many reminders with this name.",
            "Já existem lembretes demais com este nome.",
            "Ya hay demasiados recordatorios con este nombre."
        ))?;
    let now = SystemTime::now();
    let uid = format!("{}-{}@opendoo", now.duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0), std::process::id());
    std::fs::write(&path, ics(&reminder, &uid, now)).map_err(|e| {
        tr!(format!("Couldn't save the reminder: {e}"), format!("Não consegui salvar o lembrete: {e}"), format!("No pude guardar el recordatorio: {e}"))
    })?;
    let opened = if args["abrir"].as_bool().unwrap_or(true) { Some(open(&path)) } else { None };

    let (y, m, d) = date;
    let when = match time {
        Some((h, min)) => tr!(
            format!("{y}-{m:02}-{d:02} at {h:02}:{min:02}"),
            format!("{d:02}/{m:02}/{y} às {h:02}:{min:02}"),
            format!("{d:02}/{m:02}/{y} a las {h:02}:{min:02}")
        ),
        None => tr!(format!("{y}-{m:02}-{d:02} (all day)"), format!("{d:02}/{m:02}/{y} (o dia todo)"), format!("{d:02}/{m:02}/{y} (todo el día)")),
    };
    let saved = tr!(
        "The .ics file was saved; open it to import it into your calendar (Outlook, Google Calendar, Windows Calendar).",
        "O arquivo .ics foi salvo; abra-o para importar no seu calendário (Outlook, Google Agenda, Calendário do Windows).",
        "El archivo .ics se guardó; ábrelo para importarlo en tu calendario (Outlook, Google Calendar, Calendario de Windows)."
    );
    let note = match &opened {
        Some(Ok(app)) => tr!(
            format!("I asked Windows to open the reminder in {app}. To keep it, you need to confirm it there."),
            format!("Pedi ao Windows para abrir o lembrete no {app}. Para ficar salvo, é preciso confirmar por lá."),
            format!("Le pedí a Windows que abriera el recordatorio en {app}. Para que quede guardado, tienes que confirmarlo allí.")
        ),
        Some(Err(why)) => tr!(
            format!("I didn't open it in the calendar: {why}. {saved}"),
            format!("Não abri no calendário: {why}. {saved}"),
            format!("No lo abrí en el calendario: {why}. {saved}")
        ),
        None => saved.to_owned(),
    };
    Ok(json!({
        "arquivo": tidy(&path),
        "titulo": title,
        "quando": when,
        "repete": repeat,
        "aviso_dias_antes": notice_days.filter(|d| *d > 0),
        "aberto_no_calendario": matches!(opened, Some(Ok(_))),
        "app_de_calendario": opened.as_ref().and_then(|o| o.as_ref().ok()),
        "motivo_de_nao_abrir": opened.as_ref().and_then(|o| o.as_ref().err()),
        "observacao": note,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_and_folds() {
        assert_eq!(escape("Luz, água; gás\\ok\r\nfim"), "Luz\\, água\\; gás\\\\ok\\nfim");
        let long = format!("SUMMARY:{}", "ã".repeat(60));
        let folded = fold(&long);
        assert!(folded.split("\r\n").all(|l| l.len() <= 75), "{folded}");
        assert_eq!(folded.replace("\r\n ", ""), long);
    }

    #[test]
    fn writes_a_valid_ics() {
        let r = Reminder {
            title: "Pagar boleto, luz",
            date: (2026, 12, 10),
            time: Some((9, 5)),
            repeat: Some("mensal"),
            notice_days: Some(3),
            description: Some("Linha 1\nLinha 2"),
        };
        let now = UNIX_EPOCH + std::time::Duration::from_secs(1_796_428_800 + 3_723);
        let text = ics(&r, "abc@opendoo", now);
        assert!(text.ends_with("END:VCALENDAR\r\n"));
        assert!(!text.replace("\r\n", "").contains('\n'), "só CRLF");
        for line in [
            "BEGIN:VCALENDAR",
            "UID:abc@opendoo",
            "DTSTART:20261210T090500",
            "DURATION:PT30M",
            "SUMMARY:Pagar boleto\\, luz",
            "DESCRIPTION:Linha 1\\nLinha 2",
            "RRULE:FREQ=MONTHLY",
            "TRIGGER:PT0M",
            "TRIGGER:-P3D",
        ] {
            assert!(text.split("\r\n").any(|l| l == line), "falta {line}:\n{text}");
        }
        assert_eq!(text.matches("BEGIN:VALARM").count(), 2);
        assert!(text.contains(&format!("DTSTAMP:{}", utc_stamp(now))));
        assert_eq!(utc_stamp(now), "20261205T010203Z");

        let all_day = Reminder { title: "IPVA", date: (2027, 1, 31), time: None, repeat: Some("anual"), notice_days: Some(2), description: None };
        let text = ics(&all_day, "x", now);
        assert!(text.contains("DTSTART;VALUE=DATE:20270131\r\nDURATION:P1D") && text.contains("RRULE:FREQ=YEARLY"), "{text}");
        assert!(text.contains("TRIGGER:PT9H\r\n") && text.contains("TRIGGER:-PT39H\r\n"), "{text}");
    }

    #[test]
    fn validates_input() {
        assert_eq!(parse_date("2028-02-29"), Some((2028, 2, 29)));
        assert_eq!(parse_date("2027-02-29"), None);
        assert_eq!(parse_date("10/12/2026"), None);
        assert_eq!(parse_time("09:30"), Some((9, 30)));
        assert_eq!(parse_time("24:00"), None);
        assert_eq!(slug((2026, 12, 10), "Pagar o boleto da LUZ!"), "2026-12-10-pagar-o-boleto-da-luz");
        assert_eq!(slug((2026, 1, 2), "???"), "2026-01-02-lembrete");
        assert!(reminder(&json!({ "titulo": "x", "data": "2026-13-01" })).is_err());
        assert!(reminder(&json!({ "titulo": "x", "data": "2026-12-01", "repetir": "diario" })).is_err());
    }
}
