/**
 * Quantas vezes uma senha aparece em vazamentos conhecidos, pelo Have I Been Pwned (Pwned Passwords).
 * A senha não sai do computador: calcula o SHA-1 aqui, manda só os 5 primeiros caracteres e procura o resto
 * na lista que volta (k-anonimato). O serviço nunca sabe qual senha foi conferida.
 */
export async function pwnedCount(password: string, signal?: AbortSignal): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
  const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const prefix = hex.slice(0, 5);
  const suffix = hex.slice(5);
  const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { signal });
  if (!response.ok) throw new Error(`O serviço de vazamentos respondeu ${response.status}.`);
  for (const line of (await response.text()).split("\n")) {
    const [hash, count] = line.trim().split(":");
    if (hash === suffix) return Number(count) || 0;
  }
  return 0;
}

/** O resultado em palavras, com o tom do bloco. */
export function pwnedOutcome(count: number): { tone: "success" | "danger"; text: string } {
  if (count === 0) return { tone: "success", text: "Não apareceu em nenhum vazamento conhecido." };
  return { tone: "danger", text: `Apareceu ${count.toLocaleString("pt-BR")} ${count === 1 ? "vez" : "vezes"} em vazamentos.` };
}
