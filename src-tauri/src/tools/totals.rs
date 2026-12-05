//! Somas calculadas no próprio OpenDoo, sobre todas as linhas de uma planilha, CSV ou extrato OFX. O modelo só recebe
//! o começo do texto (os resultados grandes são cortados); somar à mão o que ele viu daria um total errado com cara
//! de certo. Estes números vão no campo `totais`, no começo do resultado.

use serde_json::{Value, json};

/// Um número como aparece em planilhas e extratos brasileiros ou americanos: "R$ 1.234,56", "-5,00", "1,234.56",
/// "(12,00)" (negativo de contador), "150,00 D" (débito), "89.9" (o valor cru do Excel), "1.2E-3".
pub fn number(cell: &str) -> Option<f64> {
    let mut s: String = cell.chars().filter(|c| !c.is_whitespace()).collect();
    if s.is_empty() || s.len() > 32 {
        return None;
    }
    let mut negative = false;
    if s.starts_with('(') && s.ends_with(')') {
        negative = true;
        s = s[1..s.len() - 1].to_owned();
    }
    // Os extratos marcam débito e crédito com D e C depois do valor.
    if s.len() > 1 && s[..s.len() - 1].ends_with(|c: char| c.is_ascii_digit()) {
        match s.as_bytes()[s.len() - 1] {
            b'D' | b'd' => {
                negative = true;
                s.pop();
            }
            b'C' | b'c' => {
                s.pop();
            }
            _ => {}
        }
    }
    if let Some(rest) = s.strip_suffix('-') {
        negative = true;
        s = rest.to_owned();
    }
    for _ in 0..2 {
        if let Some(rest) = s.strip_prefix('-') {
            negative = !negative;
            s = rest.to_owned();
        } else if let Some(rest) = s.strip_prefix('+') {
            s = rest.to_owned();
        }
        for currency in ["R$", "US$", "$", "€", "£"] {
            if let Some(rest) = s.strip_prefix(currency) {
                s = rest.to_owned();
            }
        }
    }
    if !s.starts_with(|c: char| c.is_ascii_digit() || c == '.' || c == ',') {
        return None;
    }
    if s.contains(['e', 'E']) {
        return s.parse::<f64>().ok().filter(|n| n.is_finite() && !s.contains(',')).map(|n| if negative { -n } else { n });
    }
    let (dots, commas) = (s.matches('.').count(), s.matches(',').count());
    let grouped = |sep: char| {
        let mut parts = s.split(sep);
        parts.next().is_some_and(|p| (1..=3).contains(&p.len())) && parts.all(|p| p.len() == 3)
    };
    let plain = match (dots, commas) {
        (0, 0) | (1, 0) => s.clone(),
        (_, 0) if grouped('.') => s.replace('.', ""),
        (0, 1) => s.replace(',', "."),
        (0, _) if grouped(',') => s.replace(',', ""),
        (d, c) if d > 0 && c > 0 => {
            // Os dois: o último é o separador decimal.
            if s.rfind(',') > s.rfind('.') { s.replace('.', "").replace(',', ".") } else { s.replace(',', "") }
        }
        _ => return None,
    };
    if plain.matches('.').count() > 1 || !plain.chars().all(|c| c.is_ascii_digit() || c == '.') || !plain.chars().any(|c| c.is_ascii_digit()) {
        return None;
    }
    plain.parse::<f64>().ok().map(|n| if negative { -n } else { n })
}

fn round2(n: f64) -> f64 {
    (n * 100.0).round() / 100.0
}

/// "A", "B"... "AA": o nome da coluna como no Excel, contando do zero.
fn letters(mut index: usize) -> String {
    let mut out = vec![];
    loop {
        out.push((b'A' + (index % 26) as u8) as char);
        if index < 26 {
            break;
        }
        index = index / 26 - 1;
    }
    out.iter().rev().collect()
}

fn plain_lower(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' => 'a',
            'é' | 'ê' => 'e',
            'í' => 'i',
            'ó' | 'ô' | 'õ' => 'o',
            'ú' | 'ü' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

#[derive(Default, Clone)]
struct Column {
    sum: f64,
    count: usize,
    text: usize,
    min: f64,
    max: f64,
    positive: f64,
    negative: f64,
}

impl Column {
    fn add(&mut self, n: f64) {
        if self.count == 0 {
            self.min = n;
            self.max = n;
        }
        self.min = self.min.min(n);
        self.max = self.max.max(n);
        self.sum += n;
        self.count += 1;
        if n >= 0.0 {
            self.positive += n;
        } else {
            self.negative += n;
        }
    }
}

/// As somas de uma tabela, alimentada linha a linha (sem guardar as linhas). O cabeçalho é a última linha sem
/// números antes da primeira com números: extratos de banco costumam ter linhas de título antes dele.
#[derive(Default)]
pub struct Table {
    header: Vec<String>,
    columns: Vec<Column>,
    rows: usize,
    total_rows: usize,
    started: bool,
}

/// Colunas que têm número mas cuja soma não quer dizer nada (datas do Excel viram números, CPF, código...).
fn not_summable(header: &str) -> bool {
    let h = plain_lower(header);
    let words = [
        "data",
        "date",
        "dia",
        "mes",
        "ano",
        "vencimento",
        "cpf",
        "cnpj",
        "cep",
        "telefone",
        "celular",
        "codigo",
        "id",
        "numero",
        "nº",
        "documento",
        "conta",
        "agencia",
        "nota fiscal",
        "parcela",
    ];
    words.iter().any(|w| h == *w || h.starts_with(&format!("{w} ")) || h.starts_with(&format!("{w}.")) || h.starts_with(&format!("{w}_")))
}

impl Table {
    pub fn feed(&mut self, row: &[String]) {
        let numbers: Vec<Option<f64>> = row.iter().map(|c| number(c)).collect();
        if !self.started {
            if numbers.iter().all(Option::is_none) {
                if row.iter().any(|c| !c.trim().is_empty()) {
                    self.header = row.iter().map(|c| c.trim().to_owned()).collect();
                }
                return;
            }
            self.started = true;
        }
        // "Total", "Subtotal", "Saldo anterior": já são somas; contá-las de novo dobraria o resultado.
        let label = row.iter().zip(&numbers).find(|(c, n)| n.is_none() && !c.trim().is_empty()).map(|(c, _)| plain_lower(c.trim()));
        if label.is_some_and(|l| ["total", "subtotal", "saldo"].iter().any(|w| l.starts_with(w))) {
            self.total_rows += 1;
            return;
        }
        self.rows += 1;
        for (i, (cell, n)) in row.iter().zip(numbers).enumerate().take(super::docs::MAX_COLUMNS) {
            if self.columns.len() <= i {
                self.columns.resize(i + 1, Column::default());
            }
            match n {
                Some(n) => self.columns[i].add(n),
                None if !cell.trim().is_empty() => self.columns[i].text += 1,
                None => {}
            }
        }
    }

    fn name(&self, i: usize) -> String {
        self.header.get(i).filter(|h| !h.is_empty()).cloned().unwrap_or_else(|| {
            let letter = letters(i);
            tr!(format!("column {letter}"), format!("coluna {letter}"), format!("columna {letter}"))
        })
    }

    /// As somas por coluna numérica e, se der para reconhecer a coluna de valor (ou as de crédito e débito), as
    /// entradas, saídas e o saldo. `None` se não há nenhuma coluna numérica.
    pub fn to_json(&self, sheet: Option<&str>) -> Option<Value> {
        let numeric: Vec<usize> = (0..self.columns.len()).filter(|&i| self.columns[i].count > 0 && self.columns[i].count >= self.columns[i].text).collect();
        let (summed, ignored): (Vec<usize>, Vec<usize>) = numeric.into_iter().partition(|&i| !not_summable(&self.name(i)));
        if summed.is_empty() {
            return None;
        }
        let columns: Vec<Value> = summed
            .iter()
            .map(|&i| {
                let c = &self.columns[i];
                json!({ "coluna": self.name(i), "soma": round2(c.sum), "contagem": c.count, "minimo": round2(c.min), "maximo": round2(c.max) })
            })
            .collect();
        let find = |keys: &[&str]| summed.iter().copied().find(|&i| keys.iter().any(|k| plain_lower(&self.name(i)).contains(k)));
        let statement = match (
            find(&["valor", "value", "amount", "quantia", "montante"]),
            find(&["credito", "credit", "entrada"]),
            find(&["debito", "debit", "saida"]),
        ) {
            (_, Some(credit), Some(debit)) => {
                let (inflow, outflow) = (self.columns[credit].sum.abs(), -self.columns[debit].sum.abs());
                Some(
                    json!({ "entradas": round2(inflow), "saidas": round2(outflow), "saldo": round2(inflow + outflow), "colunas_usadas": [self.name(credit), self.name(debit)] }),
                )
            }
            (Some(value), _, _) => {
                let c = &self.columns[value];
                Some(
                    json!({ "entradas": round2(c.positive), "saidas": round2(c.negative), "saldo": round2(c.sum), "lancamentos": c.count, "coluna_usada": self.name(value) }),
                )
            }
            _ => None,
        };
        let mut out = json!({ "linhas_somadas": self.rows, "colunas": columns });
        if let Some(name) = sheet {
            out["planilha"] = json!(name);
        }
        if let Some(statement) = statement {
            out["extrato"] = statement;
        }
        if self.total_rows > 0 {
            out["linhas_de_total_ou_saldo_ignoradas"] = json!(self.total_rows);
        }
        if !ignored.is_empty() {
            out["colunas_nao_somadas"] = json!(ignored.iter().map(|&i| self.name(i)).collect::<Vec<_>>());
        }
        Some(out)
    }
}

/// O separador de um CSV: o que aparece fora de aspas em mais linhas do começo. No empate, `;` (o do Excel em
/// português, em que a vírgula é decimal), depois tabulação, depois vírgula.
fn delimiter(text: &str) -> char {
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).take(20).collect();
    let score = |d: char| lines.iter().filter(|l| split_line(l, d).len() > 1).count();
    let mut best = (';', score(';'));
    for d in ['\t', ','] {
        let s = score(d);
        if s > best.1 {
            best = (d, s);
        }
    }
    best.0
}

/// Uma linha de CSV em células, com aspas ("a;b" é uma célula só, "" é uma aspa).
fn split_line(line: &str, delim: char) -> Vec<String> {
    let mut cells = vec![];
    let mut cell = String::new();
    let mut quoted = false;
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted && chars.peek() == Some(&'"') => {
                cell.push('"');
                chars.next();
            }
            '"' => quoted = !quoted,
            c if c == delim && !quoted => cells.push(std::mem::take(&mut cell)),
            c => cell.push(c),
        }
    }
    cells.push(cell);
    cells
}

/// As somas de um CSV inteiro.
pub fn csv_totals(text: &str) -> Option<Value> {
    let delim = delimiter(text);
    let mut table = Table::default();
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        table.feed(&split_line(line, delim));
    }
    table.to_json(None)
}

/// O valor de uma tag do OFX (`<TRNAMT>-50.00`), que no formato antigo nem sempre fecha.
fn tag<'a>(block: &'a str, upper: &str, name: &str) -> Option<&'a str> {
    let open = format!("<{name}>");
    let at = upper.find(&open)? + open.len();
    let rest = &block[at..];
    let end = rest.find(['<', '\r', '\n']).unwrap_or(rest.len());
    Some(rest[..end].trim()).filter(|v| !v.is_empty())
}

/// "20261201120000[-3:BRT]" → "2026-12-01".
fn ofx_date(raw: &str) -> Option<String> {
    let d = raw.get(..8).filter(|d| d.chars().all(|c| c.is_ascii_digit()))?;
    Some(format!("{}-{}-{}", &d[..4], &d[4..6], &d[6..]))
}

/// Entradas, saídas e saldo de um extrato OFX, somando todos os lançamentos.
pub fn ofx_totals(text: &str) -> Option<Value> {
    let upper = text.to_ascii_uppercase();
    let mut inflow = 0.0;
    let mut outflow = 0.0;
    let mut count = 0usize;
    let mut dates: Vec<String> = vec![];
    let mut at = 0;
    while let Some(start) = upper[at..].find("<STMTTRN>").map(|i| at + i + "<STMTTRN>".len()) {
        let end = upper[start..].find("</STMTTRN>").or_else(|| upper[start..].find("<STMTTRN>")).map_or(upper.len(), |i| start + i);
        let (block, block_upper) = (&text[start..end], &upper[start..end]);
        if let Some(amount) = tag(block, block_upper, "TRNAMT").and_then(number) {
            count += 1;
            if amount >= 0.0 {
                inflow += amount;
            } else {
                outflow += amount;
            }
            if let Some(date) = tag(block, block_upper, "DTPOSTED").and_then(ofx_date) {
                dates.push(date);
            }
        }
        at = end;
    }
    if count == 0 {
        return None;
    }
    dates.sort();
    let mut out = json!({
        "extrato": {
            "lancamentos": count,
            "entradas": round2(inflow),
            "saidas": round2(outflow),
            "saldo_do_periodo": round2(inflow + outflow),
            "primeira_data": dates.first(),
            "ultima_data": dates.last(),
        }
    });
    if let Some(ledger) = upper.find("<LEDGERBAL>") {
        let (block, block_upper) = (&text[ledger..], &upper[ledger..]);
        if let Some(balance) = tag(block, block_upper, "BALAMT").and_then(number) {
            out["extrato"]["saldo_final_informado_pelo_banco"] = json!(round2(balance));
            out["extrato"]["data_do_saldo"] = json!(tag(block, block_upper, "DTASOF").and_then(ofx_date));
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_numbers() {
        assert_eq!(number("R$ 1.234,56"), Some(1234.56));
        assert_eq!(number("-5,00"), Some(-5.0));
        assert_eq!(number("R$ -5,00"), Some(-5.0));
        assert_eq!(number("-R$ 5,00"), Some(-5.0));
        assert_eq!(number("1,234.56"), Some(1234.56));
        assert_eq!(number("(12,00)"), Some(-12.0));
        assert_eq!(number("150,00 D"), Some(-150.0));
        assert_eq!(number("150,00 C"), Some(150.0));
        assert_eq!(number("89.9"), Some(89.9));
        assert_eq!(number("1.234.567"), Some(1_234_567.0));
        assert_eq!(number("1.2E-3"), Some(0.0012));
        assert_eq!(number("42"), Some(42.0));
        for text in ["", "01/12/2026", "10:30", "Pão", "12%", "R$", "(11) 9999-9999", "1.2.3,4.5", "Total"] {
            assert_eq!(number(text), None, "{text}");
        }
    }

    #[test]
    fn sums_every_row_of_a_bank_csv() {
        let mut csv = String::from("Extrato de conta corrente\nData;Descrição;Valor\n");
        for i in 0..1000 {
            csv.push_str(&format!("01/12/2026;Compra {i};-10,50\n"));
        }
        csv.push_str("02/12/2026;Salário;\"5.000,00\"\nSaldo do dia;;-5.500,00\n");
        let t = csv_totals(&csv).unwrap();
        assert_eq!(t["linhas_somadas"], 1001);
        assert_eq!(t["colunas"][0]["coluna"], "Valor");
        assert_eq!(t["colunas"][0]["soma"], -5500.0);
        assert_eq!(t["colunas"][0]["minimo"], -10.5);
        assert_eq!(t["colunas"][0]["maximo"], 5000.0);
        assert_eq!(t["extrato"]["entradas"], 5000.0);
        assert_eq!(t["extrato"]["saidas"], -10500.0);
        assert_eq!(t["extrato"]["saldo"], -5500.0);
        assert_eq!(t["linhas_de_total_ou_saldo_ignoradas"], 1);
    }

    #[test]
    fn credit_and_debit_columns_and_ignored_ones() {
        let csv = "Data,Histórico,Crédito,Débito,CPF\n01/12,Pix,100.00,,12345678900\n02/12,Luz,,80.00,12345678900\n";
        let t = csv_totals(csv).unwrap();
        assert_eq!(t["extrato"]["entradas"], 100.0);
        assert_eq!(t["extrato"]["saidas"], -80.0);
        assert_eq!(t["extrato"]["saldo"], 20.0);
        assert_eq!(t["colunas_nao_somadas"], json!(["CPF"]));
        assert!(csv_totals("nome;cidade\nAna;Recife\n").is_none());
        assert_eq!(letters(0), "A");
        assert_eq!(letters(27), "AB");
    }

    #[test]
    fn sums_an_ofx_statement() {
        let ofx = "OFXHEADER:100\n<OFX><BANKTRANLIST>\n<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201120000[-3:BRT]<TRNAMT>-50.00<MEMO>Mercado</STMTTRN>\n\
                   <STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261205\n<TRNAMT>1200,00\n<MEMO>Salário\n</STMTTRN>\n\
                   <stmttrn><trntype>DEBIT<dtposted>20261203<trnamt>-25.5</stmttrn></BANKTRANLIST>\n\
                   <LEDGERBAL><BALAMT>1124.50<DTASOF>20261205</LEDGERBAL></OFX>";
        let t = ofx_totals(ofx).unwrap();
        assert_eq!(t["extrato"]["lancamentos"], 3);
        assert_eq!(t["extrato"]["entradas"], 1200.0);
        assert_eq!(t["extrato"]["saidas"], -75.5);
        assert_eq!(t["extrato"]["saldo_do_periodo"], 1124.5);
        assert_eq!(t["extrato"]["primeira_data"], "2026-12-01");
        assert_eq!(t["extrato"]["ultima_data"], "2026-12-05");
        assert_eq!(t["extrato"]["saldo_final_informado_pelo_banco"], 1124.5);
        assert!(ofx_totals("sem lançamentos").is_none());
    }
}
