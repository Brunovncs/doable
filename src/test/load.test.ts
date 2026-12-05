import { beforeEach, describe, expect, it } from "vitest";
import { initialState, load, STORAGE_KEY } from "@/state/reducer";

const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
      removeItem: (key: string) => void memory.delete(key),
    },
  });
});

describe("load", () => {
  it("sem nada salvo, começa do estado inicial", () => {
    expect(load()).toEqual({ state: initialState, damaged: null });
  });

  it("um campo corrompido volta ao padrão sem levar os outros junto", () => {
    memory.set(STORAGE_KEY, JSON.stringify({ installed: { golpe: { enabled: true } }, favorites: ["golpe"], customCategories: "quebrado" }));
    const { state, damaged } = load();
    expect(state.favorites).toEqual(["golpe"]);
    expect(state.customCategories).toEqual(initialState.customCategories);
    expect(damaged?.fields).toContain("customCategories");
  });

  it("JSON quebrado guarda o texto bruto para a cópia de segurança", () => {
    memory.set(STORAGE_KEY, "{quebrado");
    const { state, damaged } = load();
    expect(state).toBe(initialState);
    expect(damaged).toEqual({ raw: "{quebrado", fields: ["tudo"] });
  });

  it("liberações de uma conversa não sobrevivem a reabrir o app", () => {
    const run = { id: "r1", title: "Teste", startedAt: 1, status: "done", messages: [], engine: "agent", agent: { id: "codex" }, trust: { all: true } };
    memory.set(STORAGE_KEY, JSON.stringify({ runs: [run] }));
    const saved = load().state.runs[0] as unknown as Record<string, unknown>;
    expect(saved.id).toBe("r1");
    expect(saved.trust).toBeUndefined();
  });
});
