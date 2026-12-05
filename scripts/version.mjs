// Versão do OpenDoo nos três lugares que precisam concordar: package.json, tauri.conf.json e Cargo.toml.
//
//   node scripts/version.mjs              mostra as versões e falha se divergirem
//   node scripts/version.mjs set 0.2.0    troca a versão nos três arquivos
//   node scripts/version.mjs check v0.2.0 confere tag, versões e a seção "## 0.2.0" do CHANGELOG (usado no release)
//   node scripts/version.mjs notes v0.2.0 imprime o texto da seção "## 0.2.0" do CHANGELOG: as notas do release
//
// O título da seção pode ter a data depois da versão: "## 0.2.0" e "## 0.2.0 (2026-12-04)" valem os dois.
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

/** O título da versão: "## 0.3.0", sozinho ou seguido de espaço e data. "## 0.3.0-beta.1" não conta para a 0.3.0. */
const isHeading = (line, version) => line === `## ${version}` || line.startsWith(`## ${version} `);

/** O texto da seção da versão no CHANGELOG, sem o título, até o próximo "## ". null se a seção não existe. */
function section(version) {
  const lines = readFileSync(files.changelog, "utf8").split(/\r?\n/);
  const start = lines.findIndex(line => isHeading(line.trimEnd(), version));
  if (start < 0) return null;
  const next = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return lines.slice(start + 1, next < 0 ? undefined : next).join("\n").trim();
}

const tagVersion = tag => (tag ?? "").replace(/^refs\/tags\//, "").replace(/^v/, "");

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
} else if (command === "notes") {
  const version = tagVersion(arg);
  const notes = section(version);
  if (!notes) fail(`CHANGELOG.md não tem a seção "## ${version}", ou ela está vazia`);
  console.log(notes);
} else {
  const versions = read();
  const distinct = new Set(Object.values(versions));
  console.log(versions);
  if (distinct.size !== 1) fail("as versões não batem");
  const [version] = distinct;
  if (command === "check") {
    const tag = (arg ?? "").replace(/^refs\/tags\//, "");
    if (tag !== `v${version}`) fail(`a tag ${tag} não bate com a versão ${version}`);
    const notes = section(version);
    if (notes === null) fail(`CHANGELOG.md não tem a seção "## ${version}"`);
    if (!notes) fail(`a seção "## ${version}" do CHANGELOG.md está vazia: ela vira as notas do release`);
    console.log(`ok: ${tag}`);
  }
}
