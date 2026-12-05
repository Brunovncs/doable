import { describe, expect, it } from "vitest";
import { parse } from "@/lib/router";
import { canResume, isActive, nextStatus } from "@/state/runMachine";
import { openMeteoVisuals } from "@/agent/visuals/fromOpenMeteo";

describe("runMachine", () => {
  it("segue as transições válidas e recusa as outras", () => {
    expect(nextStatus("running", "ask")).toBe("waiting");
    expect(nextStatus("waiting", "answer")).toBe("running");
    expect(nextStatus("running", "finish")).toBe("done");
    expect(nextStatus("done", "finish")).toBeNull();
    expect(isActive("waiting")).toBe(true);
    expect(isActive("done")).toBe(false);
    expect(canResume("interrupted")).toBe(true);
  });
});

describe("router", () => {
  it("não quebra com endereço malformado", () => {
    expect(() => parse("#/acao/%E0")).not.toThrow();
    expect(parse("#/acao/golpe")).toEqual({ name: "action", id: "golpe" });
    expect(parse("#/qualquer")).toEqual({ name: "home" });
  });
});

describe("previsão do tempo", () => {
  it("não mostra NaN quando falta um valor", () => {
    const result = { daily: { time: ["2026-12-04", "2026-12-05"], temperature_2m_max: [30, null], temperature_2m_min: [20, null], precipitation_probability_max: [10, null], weather_code: [1, null] } };
    const shown = JSON.stringify(openMeteoVisuals("weather_forecast", result));
    expect(shown).not.toContain("NaN");
  });
});
