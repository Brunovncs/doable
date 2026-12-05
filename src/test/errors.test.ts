import { describe, expect, it } from "vitest";
import { friendlyError, isContextError } from "@/agent/errors";

describe("friendlyError", () => {
  it("traduz os casos comuns", () => {
    expect(friendlyError("connect ECONNREFUSED 127.0.0.1:1234")).toMatch(/LM Studio ou o Ollama/);
    expect(friendlyError(new Error("401 Unauthorized"))).toMatch(/chave de acesso foi recusada/);
    expect(friendlyError("HTTP 429 Too Many Requests")).toMatch(/limite de uso/);
    expect(friendlyError("request timed out")).toMatch(/demorou demais/);
    expect(friendlyError("'npx' is not recognized as an internal or external command")).toMatch(/Node\.js/);
  });

  it("deixa como está o que já veio em português", () => {
    expect(friendlyError("Não consegui abrir o arquivo.")).toBe("Não consegui abrir o arquivo.");
  });

  it("reconhece contexto cheio e nunca devolve vazio", () => {
    expect(isContextError("This model's maximum context length is 16384 tokens")).toBe(true);
    expect(friendlyError("")).not.toBe("");
  });
});
