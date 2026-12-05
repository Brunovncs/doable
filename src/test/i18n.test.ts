import { afterAll, describe, expect, it } from "vitest";
import { actionById, actions, categories, collections, mcps, passwordField } from "@/data/catalog";
import { catalogText } from "@/data/catalog-text";
import { setLang } from "@/i18n";
import { applyCatalogLanguage } from "@/i18n/catalog";

// O português de cada texto, antes de qualquer troca: as traduções são conferidas contra ele.
const pt = new Map(actions.map(a => [a.id, { steps: a.steps.length, can: a.can.length, never: a.never.length, input: a.input }]));

describe.each(["en", "es"] as const)("catálogo em %s", lang => {
  const text = catalogText[lang];

  it("traduz todas as categorias e a caixa de senha", () => {
    for (const c of categories) expect(text.categories[c.id], c.id).toBeTruthy();
    for (const key of ["title", "detail", "label", "submitLabel", "note"] as const) expect(text.passwordField[key], key).toBeTruthy();
  });

  it("traduz todos os MCPs, com as mesmas legendas de ferramenta", () => {
    expect(Object.keys(text.mcps).sort()).toEqual(mcps.map(m => m.id).sort());
    for (const m of mcps) {
      const t = text.mcps[m.id];
      expect(t.name && t.description, m.id).toBeTruthy();
      expect(Object.keys(t.labels ?? {}).sort(), m.id).toEqual(Object.keys(m.labels ?? {}).sort());
    }
  });

  it("traduz todas as ações, passo por passo", () => {
    expect(Object.keys(text.actions).sort()).toEqual(actions.map(a => a.id).sort());
    for (const [id, t] of Object.entries(text.actions)) {
      const orig = pt.get(id)!;
      expect(t.name && t.summary && t.description, id).toBeTruthy();
      expect(t.steps.length, `${id}: passos`).toBe(orig.steps);
      expect(t.can.length, `${id}: pode`).toBe(orig.can);
      expect(t.never.length, `${id}: nunca`).toBe(orig.never);
      expect(t.tags.length, `${id}: etiquetas`).toBeGreaterThan(0);
      // A caixa de senha é traduzida uma vez (passwordField); as outras caixas, em cada ação.
      if (orig.input && orig.input !== passwordField) expect(t.input?.title, `${id}: caixa`).toBeTruthy();
    }
  });

  it("traduz todas as coleções", () => {
    expect(Object.keys(text.collections).sort()).toEqual(collections.map(c => c.id).sort());
  });
});

describe("troca de idioma do catálogo", () => {
  afterAll(() => {
    setLang("pt-BR");
    applyCatalogLanguage("pt-BR", catalogText);
  });

  it("troca os textos nos próprios objetos e volta ao português", () => {
    const action = actionById.get("analisar-pc")!;
    const ptName = action.name;
    applyCatalogLanguage("en", catalogText);
    expect(action.name).toBe(catalogText.en.actions["analisar-pc"]?.name ?? ptName);
    expect(passwordField.title).toBe(catalogText.en.passwordField.title || passwordField.title);
    applyCatalogLanguage("pt-BR", catalogText);
    expect(action.name).toBe(ptName);
  });
});
