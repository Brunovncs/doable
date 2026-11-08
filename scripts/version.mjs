// Versão do Doable nos três lugares que precisam concordar: package.json, tauri.conf.json e Cargo.toml.
//
//   node scripts/version.mjs              mostra as versões e falha se divergirem
//   node scripts/version.mjs set 0.2.0    troca a versão nos três arquivos
//   node scripts/version.mjs check v0.2.0 confere tag, versões e a seção "## 0.2.0" do CHANGELOG (usado no release)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = {
  package: join(root, "package.json"),
  tauri: join(root, "src-tauri", "tauri.conf.json"),
  cargo: join(root, "src-tauri", "Cargo.toml"),
  changelog: join(root, "CHANGELOG.md"),
};
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

function read() {
  const cargo = readFileSync(files.cargo, "utf8");
  return {
    package: JSON.parse(readFileSync(files.package, "utf8")).version,
    tauri: JSON.parse(readFileSync(files.tauri, "utf8")).version,
    cargo: /^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(cargo)?.[1],
  };
}

function fail(message) {
  console.error(`erro: ${message}`);
  process.exit(1);
}

const [command, arg] = process.argv.slice(2);

if (command === "set") {
  if (!arg || !SEMVER.test(arg)) fail(`versão inválida: ${arg ?? "(vazia)"}`);
  for (const key of ["package", "tauri"]) {
    const json = JSON.parse(readFileSync(files[key], "utf8"));
    json.version = arg;
    writeFileSync(files[key], `${JSON.stringify(json, null, 2)}\n`);
  }
  const cargo = readFileSync(files.cargo, "utf8").replace(/^(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m, `$1${arg}$2`);
  writeFileSync(files.cargo, cargo);
  console.log(`versão ${arg} em package.json, tauri.conf.json e Cargo.toml. Rode "cargo check" em src-tauri para atualizar o Cargo.lock.`);
} else {
  const versions = read();
  const distinct = new Set(Object.values(versions));
  console.log(versions);
  if (distinct.size !== 1) fail("as versões não batem");
  const [version] = distinct;
  if (command === "check") {
    const tag = (arg ?? "").replace(/^refs\/tags\//, "");
    if (tag !== `v${version}`) fail(`a tag ${tag} não bate com a versão ${version}`);
    const changelog = readFileSync(files.changelog, "utf8");
    if (!new RegExp(`^## ${version.replace(/\./g, "\\.")}\\b`, "m").test(changelog)) fail(`CHANGELOG.md não tem a seção "## ${version}"`);
    console.log(`ok: ${tag}`);
  }
}
