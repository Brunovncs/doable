import { describe, expect, it } from "vitest";
import { migrateLegacyStorage } from "@/state/legacy";

function memoryStorage(initial: Record<string, string>): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    key: i => [...data.keys()][i] ?? null,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: k => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe("chaves do Doable", () => {
  it("passam para o nome novo, com a origem dos passos do app", () => {
    const s = memoryStorage({
      "doable:v2": '{"runs":[{"tool":{"source":"doable"}},{"tool":{"source":"mcp"}}]}',
      "doable:idioma": "es",
      outra: "fica",
    });
    migrateLegacyStorage(s);
    expect(s.getItem("opendoo:v2")).toBe('{"runs":[{"tool":{"source":"opendoo"}},{"tool":{"source":"mcp"}}]}');
    expect(s.getItem("opendoo:idioma")).toBe("es");
    expect(s.getItem("doable:v2")).toBeNull();
    expect(s.getItem("doable:idioma")).toBeNull();
    expect(s.getItem("outra")).toBe("fica");
  });

  it("não trocam o que o OpenDoo já gravou", () => {
    const s = memoryStorage({ "doable:idioma": "es", "opendoo:idioma": "en" });
    migrateLegacyStorage(s);
    expect(s.getItem("opendoo:idioma")).toBe("en");
    expect(s.getItem("doable:idioma")).toBeNull();
  });
});
