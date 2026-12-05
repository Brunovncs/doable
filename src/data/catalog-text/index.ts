import type { CatalogText } from "@/i18n/catalog";
import { part as enA } from "./en-a";
import { part as enB } from "./en-b";
import { part as esA } from "./es-a";
import { part as esB } from "./es-b";

/** As traduções do catálogo, por idioma. O português é o próprio data/catalog.ts. */
export const catalogText: Record<"en" | "es", CatalogText> = {
  en: { ...enA, ...enB, actions: { ...enA.actions, ...enB.actions } },
  es: { ...esA, ...esB, actions: { ...esA.actions, ...esB.actions } },
};
