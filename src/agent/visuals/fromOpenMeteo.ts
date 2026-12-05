import type { Sky, Visual } from "@/data/types";
import { locale, texts } from "@/i18n";

const t = texts({
  en: {
    today: "Today",
    tomorrow: "Tomorrow",
    nextDays: (n: number) => `Next ${n} days`,
    rainiest: (day: string) => `Best chance of rain: ${day}`,
  },
  "pt-BR": {
    today: "Hoje",
    tomorrow: "Amanhã",
    nextDays: (n: number) => `Próximos ${n} dias`,
    rainiest: (day: string) => `Mais chance de chuva: ${day.toLowerCase()}`,
  },
  es: {
    today: "Hoy",
    tomorrow: "Mañana",
    nextDays: (n: number) => `Próximos ${n} días`,
    rainiest: (day: string) => `Más probabilidad de lluvia: ${day.toLowerCase()}`,
  },
});

/**
 * Previsão do Open-Meteo em blocos. O servidor repassa o JSON da API (`daily.time`, `temperature_2m_max`...); se o
 * formato não bater, nada é desenhado e a resposta do modelo segue sozinha.
 */
export function openMeteoVisuals(name: string, result: unknown): Visual[] {
  if (name !== "weather_forecast") return [];
  const daily = findDaily(result, 0);
  if (!daily) return [];
  const time = daily.time as string[];
  const max = nums(daily.temperature_2m_max);
  const min = nums(daily.temperature_2m_min);
  if (!max.some(Number.isFinite) || max.length !== min.length) return [];
  const rain = nums(daily.precipitation_probability_max ?? daily.precipitation_probability_mean);
  // Sem a chance de chuva, vale o volume previsto (o modelo nem sempre pede as duas coisas).
  const mm = nums(daily.precipitation_sum ?? daily.rain_sum);
  const codes = nums(daily.weather_code ?? daily.weathercode);
  const hasRain = rain.some(Number.isFinite);
  const hasMm = mm.some(Number.isFinite);
  // Um dia sem máxima ou mínima (o Open-Meteo manda `null` no fim da janela) fica de fora em vez de virar "NaN°".
  const days = time
    .slice(0, 7)
    .map((iso, i) => ({ label: dayLabel(iso, i), max: max[i], min: min[i], rain: hasRain ? finite(rain[i]) : undefined, rainMm: !hasRain && hasMm ? finite(mm[i]) : undefined, sky: sky(finite(codes[i])) }))
    .filter(d => Number.isFinite(d.max) && Number.isFinite(d.min));
  if (!days.length) return [];
  const wettest = days.reduce((a, b) => ((b.rain ?? 0) > (a.rain ?? 0) ? b : a), days[0]);
  const caption = wettest && (wettest.rain ?? 0) >= 60 ? t().rainiest(wettest.label) : undefined;
  return [{ type: "forecast", title: days.length > 1 ? t().nextDays(days.length) : t().today, caption, days }];
}

function findDaily(v: unknown, depth: number): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || depth > 3) return null;
  const o = v as Record<string, unknown>;
  const d = o.daily as Record<string, unknown> | undefined;
  if (d && Array.isArray(d.time) && d.time.length) return d;
  for (const value of Object.values(o)) {
    const found = findDaily(value, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Mantém a posição de cada dia: um valor ausente vira NaN no lugar dele, sem puxar os dias seguintes. */
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map(x => (typeof x === "number" ? x : x === null || x === undefined || x === "" ? Number.NaN : Number(x))) : []);

const finite = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : undefined);

function dayLabel(iso: string, i: number): string {
  if (i === 0) return t().today;
  if (i === 1) return t().tomorrow;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const week = d.toLocaleDateString(locale(), { weekday: "short" }).replace(".", "");
  return `${week[0].toUpperCase()}${week.slice(1)}, ${d.getDate()}`;
}

/** Códigos de tempo da OMM, como o Open-Meteo devolve. */
function sky(code: number | undefined): Sky {
  if (code === undefined) return "partly";
  if (code === 0) return "sun";
  if (code <= 2) return "partly";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "rain";
}
