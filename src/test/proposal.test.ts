import { describe, expect, it } from "vitest";
import { parseProposal } from "@/data/prompt";

const H = "## Mudanças propostas";

describe("parseProposal", () => {
  it("lê os itens logo abaixo do cabeçalho", () => {
    expect(parseProposal(`${H}\n- A\n- B`)).toEqual(["A", "B"]);
    expect(parseProposal(`${H}\n\n1. A\n2) B\n`)).toEqual(["A", "B"]);
  });

  it("para na próxima seção, divisória ou parágrafo", () => {
    expect(parseProposal(`${H}\n- A\n\n## Observações\n- C`)).toEqual(["A"]);
    expect(parseProposal(`${H}\n- A\nObservações:\n- C`)).toEqual(["A"]);
    expect(parseProposal(`${H}\n- A\n---\n- C`)).toEqual(["A"]);
  });

  it("junta a continuação recuada ao item", () => {
    expect(parseProposal(`${H}\n- A\n  continua aqui\n- B`)).toEqual(["A continua aqui", "B"]);
  });

  it("não pede nada na dúvida", () => {
    expect(parseProposal(`${H}\nNenhuma por enquanto.\n\n- C`)).toEqual([]);
    expect(parseProposal(`Veja a seção ${H} abaixo\n- C`)).toEqual([]);
    expect(parseProposal("Sem mudanças.")).toEqual([]);
  });

  it("reconhece o título nos três idiomas, sem diferenciar maiúsculas", () => {
    expect(parseProposal("## Proposed Changes\n- A")).toEqual(["A"]);
    expect(parseProposal("## Cambios propuestos\n- A")).toEqual(["A"]);
  });

  it("usa só a última proposta e tira o negrito", () => {
    expect(parseProposal(`${H}\n- velho\n\ntexto\n\n${H}\n- **Apagar** a pasta X`)).toEqual(["Apagar a pasta X"]);
  });
});
