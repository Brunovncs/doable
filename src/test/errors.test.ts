import { afterEach, describe, expect, it } from "vitest";
import { friendlyError, isContextError } from "@/agent/errors";
import { setLang } from "@/i18n";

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

describe("friendlyError em outros idiomas", () => {
  afterEach(() => setLang("pt-BR"));

  it("reconhece o Node.js ausente pelas mensagens do Rust em inglês e espanhol", () => {
    setLang("en");
    expect(friendlyError("Couldn't run npx (is Node.js installed?): program not found")).toMatch(/^Node\.js isn't installed/);
    setLang("es");
    expect(friendlyError("No pude ejecutar npx (¿está instalado Node.js?): program not found")).toMatch(/^Node\.js no está instalado/);
  });

  it("deixa como está a frase que o Rust já traduziu", () => {
    setLang("en");
    expect(friendlyError("No credits on OpenRouter. Add credits to your account and try again.")).toBe("No credits on OpenRouter. Add credits to your account and try again.");
    expect(friendlyError("connect ECONNREFUSED 127.0.0.1:1234")).toMatch(/LM Studio or Ollama/);
    setLang("es");
    expect(friendlyError("Revisa la clave e inténtalo de nuevo.")).toBe("Revisa la clave e inténtalo de nuevo.");
  });
});
