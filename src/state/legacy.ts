/**
 * O OpenDoo se chamava Doable até a 0.3.0, e o que ele guardava no localStorage tem o nome antigo nas chaves
 * (`doable:v2`, `doable:idioma`...). Este módulo é importado antes de todos os outros em main.tsx: as chaves mudam de
 * nome antes de qualquer leitura. Uma chave que o OpenDoo já gravou fica como está.
 */
const OLD = "doable:";
const NEW = "opendoo:";

export function migrateLegacyStorage(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => k?.startsWith(OLD) === true);
  for (const key of keys) {
    const value = storage.getItem(key);
    const target = NEW + key.slice(OLD.length);
    // No histórico, os passos do próprio app eram marcados com a origem "doable".
    if (value !== null && storage.getItem(target) === null) storage.setItem(target, value.replaceAll('"source":"doable"', '"source":"opendoo"'));
    storage.removeItem(key);
  }
}

try {
  migrateLegacyStorage(localStorage);
} catch {
  // Sem armazenamento (ou cheio): o app abre e avisa como sempre avisou.
}
