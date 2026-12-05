import { Fragment, type ReactNode } from "react";
import styles from "./Markdown.module.css";

const bullet = /^\s*[-*•]\s+/;
const numbered = /^\s*\d+[.)]\s+/;
const heading = /^(#{1,6})\s+(.*)$/;
const fence = /^\s*(```|~~~)/;
const rule = /^\s*([-*_])(\s*\1){2,}\s*$/;
const quote = /^\s*>\s?/;
const tableRow = /^\s*\|.*\|\s*$/;
const tableDivider = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const startsBlock = (line: string) =>
  bullet.test(line) || numbered.test(line) || heading.test(line) || fence.test(line) || rule.test(line) || quote.test(line) || tableRow.test(line);

/**
 * Markdown das respostas do modelo: parágrafos, títulos, listas, citações, tabelas, blocos de código, separadores,
 * **negrito**, *itálico* e `código`. Monta elementos React, nunca HTML, então o texto do modelo não injeta nada na página.
 */
export function Markdown({ text }: { text: string }) {
  return <div className={styles.root}>{blocks(text.replace(/\r/g, "").split("\n"))}</div>;
}

function blocks(lines: string[]): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (fence.test(line)) {
      const mark = fence.exec(line)![1];
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(mark)) code.push(lines[i++]);
      i++;
      // Durante o streaming a cerca ainda não fechou: o bloco aparece mesmo assim, sem as crases.
      out.push(
        <pre key={i} className={styles.pre}>
          <code>{dedent(code).join("\n")}</code>
        </pre>,
      );
      continue;
    }
    if (rule.test(line)) {
      out.push(<hr key={i} className={styles.rule} />);
      i++;
      continue;
    }
    const h = heading.exec(line);
    if (h) {
      // A página já tem o h1 (o título da conversa) e os seus h2: o título da resposta começa no h3, para quem navega por títulos.
      const Heading = h[1].length <= 2 ? "h3" : h[1].length === 3 ? "h4" : "h5";
      out.push(
        <Heading key={i} className={styles.heading}>
          {inline(h[2])}
        </Heading>,
      );
      i++;
      continue;
    }
    if (quote.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && quote.test(lines[i])) inner.push(lines[i++].replace(quote, ""));
      out.push(
        <blockquote key={i} className={styles.quote}>
          {blocks(inner)}
        </blockquote>,
      );
      continue;
    }
    if (tableRow.test(line) && i + 1 < lines.length && tableDivider.test(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && tableRow.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        <div key={i} className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {head.map((c, n) => (
                  <th key={n}>{inline(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {head.map((_, n) => (
                    <td key={n}>{inline(row[n] ?? "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const pattern = ordered ? numbered : bullet;
      const start = ordered ? Number(/\d+/.exec(line)![0]) : 1;
      const items: string[] = [];
      while (i < lines.length) {
        if (pattern.test(lines[i])) items.push(lines[i++].replace(pattern, ""));
        else if (/^\s{2,}\S/.test(lines[i]) && !startsBlock(lines[i])) items[items.length - 1] += ` ${lines[i++].trim()}`;
        // Modelos separam itens com linha em branco ("1.", linha vazia, "2."): continua a mesma lista.
        else if (!lines[i].trim() && i + 1 < lines.length && pattern.test(lines[i + 1])) i++;
        else break;
      }
      const List = ordered ? "ol" : "ul";
      out.push(
        <List key={i} className={styles.list} start={ordered && start !== 1 ? start : undefined}>
          {items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i]))) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(
      <p key={i} className={styles.paragraph}>
        {para.map((p, n) => (
          <Fragment key={n}>
            {n > 0 && <br />}
            {inline(p)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return out;
}

function dedent(lines: string[]): string[] {
  const indent = Math.min(...lines.filter(l => l.trim()).map(l => /^\s*/.exec(l)![0].length));
  return Number.isFinite(indent) && indent > 0 ? lines.map(l => l.slice(indent)) : lines;
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map(c => c.trim());
}

/** Tira a barra de escape do Markdown (`C:\\` vira `C:\`, `\*` vira `*`). Barras de caminhos comuns ficam. */
const unescape = (text: string) => text.replace(/\\([\\`*_{}[\]()#+\-.!|>])/g, "$1");

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) out.push(unescape(text.slice(last, start)));
    const token = match[0];
    if (token.startsWith("`")) out.push(<code key={start}>{token.slice(1, -1)}</code>);
    else if (token.startsWith("**") || token.startsWith("__")) out.push(<strong key={start}>{unescape(token.slice(2, -2))}</strong>);
    else out.push(<em key={start}>{unescape(token.slice(1, -1))}</em>);
    last = start + token.length;
  }
  if (last < text.length) out.push(unescape(text.slice(last)));
  return out;
}
