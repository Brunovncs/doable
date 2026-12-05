import { invoke, isTauri } from "@tauri-apps/api/core";
import { catalogText } from "@/data/catalog-text";
import { applyCatalogLanguage } from "./catalog";
import { isLang, lang, setLang, type Lang } from "./index";

/** O idioma escolhido no app, fora do estado: "Recomeçar do zero" não muda o idioma. */
const LANG_KEY = "opendoo:idioma";
/** O último idioma do instalador que o app viu. Uma instalação nova com outro idioma vale mais que a escolha antiga. */
const INSTALLER_KEY = "opendoo:idioma-instalador";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento o idioma vale só até fechar.
  }
}

function apply(next: Lang) {
  setLang(next);
  applyCatalogLanguage(next, catalogText);
  // As ferramentas do OpenDoo (Rust) também respondem neste idioma.
  if (isTauri()) void invoke("set_language", { lang: next }).catch(() => undefined);
}

/**
 * O idioma ao abrir. Na ordem: o do instalador, se mudou desde a última vez (instalar de novo escolhendo outro
 * idioma); o escolhido no app; o do instalador; inglês.
 */
export async function initLanguage(): Promise<Lang> {
  let installer: string | null = null;
  if (isTauri()) installer = await invoke<string | null>("installer_language").catch(() => null);
  const saved = read(LANG_KEY);
  const seen = read(INSTALLER_KEY);
  let next: Lang = "en";
  if (isLang(installer) && installer !== seen) {
    next = installer;
    write(INSTALLER_KEY, installer);
    write(LANG_KEY, installer);
  } else if (isLang(saved)) next = saved;
  else if (isLang(installer)) next = installer;
  apply(next);
  if (typeof document !== "undefined") document.documentElement.lang = next;
  return next;
}

/** Troca o idioma pelo app (Configurações). A tela inteira é montada de novo no idioma novo. */
export function chooseLanguage(next: Lang) {
  write(LANG_KEY, next);
  if (next !== lang()) apply(next);
}
