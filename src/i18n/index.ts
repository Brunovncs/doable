import { useSyncExternalStore } from "react";

/**
 * Os idiomas do OpenDoo. O inglês é o padrão: o instalador grava o escolhido no registro e o app abre nele
 * (language.ts). Os textos ficam junto de quem os usa, nos três idiomas, com `texts`.
 */
export type Lang = "en" | "pt-BR" | "es";

export const languages: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "es", label: "Español" },
];

export const isLang = (value: unknown): value is Lang => value === "en" || value === "pt-BR" || value === "es";

let current: Lang = "en";
const listeners = new Set<() => void>();

/** O idioma de agora. Lido na hora de montar cada texto, não na importação do módulo. */
export const lang = (): Lang => current;

/** Para Intl e toLocaleString: o inglês formata como nos Estados Unidos (1,234.5; Jan 5). */
export const locale = (): string => (current === "en" ? "en-US" : current);

/** Troca o idioma e avisa quem escuta. Quem chama de fora do i18n é language.ts, que também traduz o catálogo. */
export function setLang(next: Lang) {
  if (next === current) return;
  current = next;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

export function onLangChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(onLangChange, lang);
}

type Entry = string | ((...args: never[]) => string);
type Dict = Record<string, Entry>;
/** Os outros idiomas têm exatamente as chaves do inglês, e as funções os mesmos parâmetros. */
type Same<T extends Dict> = { [K in keyof T]: T[K] };

/**
 * Os textos de um módulo nos três idiomas. Devolve uma função que entrega os do idioma de agora: chame dentro da
 * renderização ou da função que monta o texto, nunca guarde o resultado no módulo.
 *
 *   const t = texts({ en: { title: "Settings", runs: (n: number) => `${n} runs` }, "pt-BR": {...}, es: {...} });
 *   t().title; t().runs(3);
 */
export function texts<T extends Dict>(all: { en: T; "pt-BR": Same<T>; es: Same<T> }): () => T {
  return () => all[current] as T;
}

/** Um texto solto nos três idiomas, para listas e constantes pequenas. */
export const tr = (en: string, pt: string, es: string): string => (current === "pt-BR" ? pt : current === "es" ? es : en);
