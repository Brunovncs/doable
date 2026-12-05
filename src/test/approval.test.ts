import { describe, expect, it } from "vitest";
import { matchesApproved } from "@/agent/agentRunner";
import { approvalFor } from "@/agent/tools";

const ask = (kind: "move" | "delete" | "edit" | "execute" | "fetch", title: string, detail: string | null = null) => ({ type: "permission" as const, request: 1, kind, title, detail });

describe("matchesApproved", () => {
  const approved = ["Mover C:\\Users\\ana\\Downloads\\a.jpg para Imagens"];

  it("libera o mesmo tipo de mudança no mesmo arquivo", () => {
    expect(matchesApproved(approved, ask("move", "Move C:\\Users\\ana\\Downloads\\a.jpg to C:\\Users\\ana\\Pictures\\Imagens"))).toBe(true);
  });

  it("pergunta para outro arquivo, outro tipo de mudança ou pasta inteira", () => {
    expect(matchesApproved(approved, ask("move", "Move C:\\Users\\ana\\Downloads\\b.jpg to C:\\Users\\ana\\Imagens"))).toBe(false);
    expect(matchesApproved(approved, ask("delete", "Delete C:\\Users\\ana\\Downloads\\a.jpg"))).toBe(false);
    expect(matchesApproved(approved, ask("move", "Move C:\\Users\\ana\\Downloads to C:\\Users\\ana\\Imagens"))).toBe(false);
  });

  it("nunca libera curinga, comando encadeado ou pedido sem caminho", () => {
    expect(matchesApproved(approved, ask("execute", "Move-Item", "Move-Item C:\\Users\\ana\\Downloads\\*.jpg C:\\Users\\ana\\Imagens"))).toBe(false);
    expect(matchesApproved(approved, ask("execute", "Move-Item", "Move-Item a.jpg Imagens; Remove-Item C:\\tmp"))).toBe(false);
    expect(matchesApproved(approved, ask("fetch", "https://exemplo.com"))).toBe(false);
    expect(matchesApproved([], ask("move", "Move a.jpg to Imagens"))).toBe(false);
  });
});

describe("approvalFor", () => {
  it("mostra cada origem e avisa quando é uma pasta inteira", () => {
    const card = approvalFor("files_copy", { arquivos: ["C:\\Users\\ana\\Fotos", "C:\\Users\\ana\\nota.txt"], destino: "E:\\Backup" }, "opendoo-files");
    expect(card?.title).toBe("Copiar 2 itens para Backup");
    expect(card?.detail).toContain("Destino: E:\\Backup.");
    expect(card?.detail).toContain("pasta inteira");
    expect(card?.items?.map(i => i.label)).toEqual(["Pasta Fotos", "nota.txt"]);
    expect(card?.same?.key).toBe("mcp:opendoo-files:files_copy");
  });

  it("descreve o lembrete com data, hora e repetição", () => {
    const card = approvalFor("calendar_reminder", { titulo: "IPVA", data: "2027-01-15", hora: "09:00", repetir: "anual" });
    expect(card?.items).toEqual([{ label: "IPVA", meta: "2027-01-15 às 09:00, todo ano" }]);
  });
});
