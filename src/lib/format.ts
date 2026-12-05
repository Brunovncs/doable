import { locale, texts } from "@/i18n";

const t = texts({
  en: { now: "now", night: "Good evening", morning: "Good morning", afternoon: "Good afternoon", usd: (n: string) => `$${n}` },
  "pt-BR": { now: "agora", night: "Boa noite", morning: "Bom dia", afternoon: "Boa tarde", usd: (n: string) => `US$ ${n}` },
  es: { now: "ahora", night: "Buenas noches", morning: "Buenos días", afternoon: "Buenas tardes", usd: (n: string) => `US$ ${n}` },
});

/** Valores pequenos (frações de centavo) ganham mais casas decimais. */
export function formatUsd(n: number): string {
  const digits = n !== 0 && Math.abs(n) < 0.1 ? 4 : 2;
  return t().usd(n.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: digits }));
}

export function formatWhen(timestamp: number, now: number): string {
  const relative = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const minutes = Math.round((timestamp - now) / 60_000);
  if (Math.abs(minutes) < 1) return t().now;
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

export function greeting(hour: number) {
  if (hour < 5) return t().night;
  if (hour < 12) return t().morning;
  if (hour < 18) return t().afternoon;
  return t().night;
}

export const formatGb = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString(locale(), { maximumFractionDigits: 1 })} GB`;

/** Tamanho de arquivo em GB decimais, como o LM Studio e o Explorer mostram downloads. */
export const formatSize = (bytes: number) => `${(bytes / 1e9).toLocaleString(locale(), { maximumFractionDigits: 1 })} GB`;
