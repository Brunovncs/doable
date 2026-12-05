import type { Visual } from "@/data/types";
import { texts } from "@/i18n";

const t = texts({
  en: { news: "News found", web: "What the search found" },
  "pt-BR": { news: "Notícias encontradas", web: "O que a busca encontrou" },
  es: { news: "Noticias encontradas", web: "Lo que encontró la búsqueda" },
});

/**
 * Resultados do DuckDuckGo em lista: título e site. O OpenDoo roda o servidor com `DDG_OUTPUT_FORMAT=json`; o formato
 * compacto padrão ("[1] título | trecho | site url") também é lido, caso o servidor responda nele.
 */
export function searchVisuals(name: string, result: unknown): Visual[] {
  const news = name === "duckduckgo_news_search";
  if (!news && name !== "duckduckgo_web_search") return [];
  const rows = Array.isArray(result) ? fromJson(result) : typeof result === "string" ? fromDense(result) : [];
  if (!rows.length) return [];
  return [
    {
      type: "list",
      title: news ? t().news : t().web,
      items: rows.slice(0, 6).map(r => ({ label: r.title, meta: [site(r.host || r.url), r.when].filter(Boolean).join(" · ") })),
    },
  ];
}

interface Row {
  title: string;
  url: string;
  host: string;
  when: string;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function fromJson(items: unknown[]): Row[] {
  return items
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    .map(r => ({ title: clean(text(r.title)), url: text(r.url), host: text(r.hostname) || text(r.source), when: text(r.relativeTime) || text(r.date) }))
    .filter(r => r.title);
}

function fromDense(out: string): Row[] {
  return out
    .split("\n")
    .map(line => /^\[\d+\]\s*(.+?)\s*\|.*\|\s*(\S+)\s+(https?:\/\/\S+)/.exec(line))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map(m => ({ title: clean(m[1]), host: m[2], url: m[3], when: "" }));
}

/** Os títulos vêm com entidades HTML ("&amp;") e com o nome do site repetido no fim ("... - Folha"). */
const clean = (title: string) =>
  title
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/<\/?b>/g, "");

const site = (host: string) => {
  try {
    return (host.includes("://") ? new URL(host).hostname : host).replace(/^www\./, "");
  } catch {
    return host;
  }
};
