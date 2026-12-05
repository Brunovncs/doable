import type { Tone, Visual } from "@/data/types";
import { locale, texts } from "@/i18n";
import { agenticdiskVisuals } from "./fromAgenticdisk";
import { openMeteoVisuals } from "./fromOpenMeteo";
import { searchVisuals } from "./fromSearch";
import { folderName, programName } from "./names";

const t = texts({
  en: {
    disk: (unit: string) => `Disk ${unit}`,
    freeOf: (free: string, total: string) => `${free} free of ${total}`,
    memory: "Memory",
    memoryInUse: (used: string, total: string) => `${used} of ${total} in use`,
    yourComputerNow: "Your computer right now",
    heavyNow: "What's using the most memory right now",
    startup: "Open when Windows starts",
    activeOf: (active: number, total: number) => `${active} active of ${total}`,
    showing: (n: number) => `, showing ${n}`,
    topCrash: (program: string, times: number) => ` The program that closed with an error most often was ${program} (${times} times in 30 days).`,
    noBlueScreens: (days: number) => `No blue screens in the last ${days} days`,
    noCrashDetail: (top: string) => `Windows hasn't frozen or shut down on its own.${top}`,
    blueScreens: (n: number) => (n === 1 ? "1 blue screen" : `${n} blue screens`),
    unexpectedShutdowns: (n: number) => (n === 1 ? "1 unexpected shutdown" : `${n} unexpected shutdowns`),
    problemsTitle: (parts: string[], days: number) => `${parts.join(" and ")} in the last ${days} days`,
    notNormal: (top: string) => `This isn't normal and is worth looking into.${top}`,
    yourFolders: "Your folders",
    measuredTotal: (size: string) => `${size} adding up the measured folders`,
    largestFiles: "Largest files",
    unusedFor: (days: number) => ` · unused for ${days} days`,
    timeToInternet: "Time to reach the internet",
    failedOf: (fails: number, tries: number) => `${fails} of ${tries} failed`,
    average: (ms: number) => `${ms} ms on average`,
    failed: "Failed",
    slow: "Slow",
    normal: "Normal",
  },
  "pt-BR": {
    disk: (unit: string) => `Disco ${unit}`,
    freeOf: (free: string, total: string) => `${free} livres de ${total}`,
    memory: "Memória",
    memoryInUse: (used: string, total: string) => `${used} de ${total} em uso`,
    yourComputerNow: "Seu computador agora",
    heavyNow: "O que mais usa memória agora",
    startup: "Abrem junto com o Windows",
    activeOf: (active: number, total: number) => `${active} ativos de ${total}`,
    showing: (n: number) => `, mostrando ${n}`,
    topCrash: (program: string, times: number) => ` O programa que mais fechou com erro foi ${program} (${times} vezes em 30 dias).`,
    noBlueScreens: (days: number) => `Nenhuma tela azul nos últimos ${days} dias`,
    noCrashDetail: (top: string) => `O Windows não travou nem desligou sozinho.${top}`,
    blueScreens: (n: number) => `${n} ${n === 1 ? "tela azul" : "telas azuis"}`,
    unexpectedShutdowns: (n: number) => `${n} ${n === 1 ? "desligamento inesperado" : "desligamentos inesperados"}`,
    problemsTitle: (parts: string[], days: number) => `${parts.join(" e ")} nos últimos ${days} dias`,
    notNormal: (top: string) => `Isso não é normal e vale investigar.${top}`,
    yourFolders: "Suas pastas",
    measuredTotal: (size: string) => `${size} somando as pastas medidas`,
    largestFiles: "Maiores arquivos",
    unusedFor: (days: number) => ` · sem uso há ${days} dias`,
    timeToInternet: "Tempo até a internet",
    failedOf: (fails: number, tries: number) => `${fails} de ${tries} falharam`,
    average: (ms: number) => `${ms} ms em média`,
    failed: "Falhou",
    slow: "Lento",
    normal: "Normal",
  },
  es: {
    disk: (unit: string) => `Disco ${unit}`,
    freeOf: (free: string, total: string) => `${free} libres de ${total}`,
    memory: "Memoria",
    memoryInUse: (used: string, total: string) => `${used} de ${total} en uso`,
    yourComputerNow: "Tu computadora ahora",
    heavyNow: "Lo que más memoria usa ahora",
    startup: "Se abren al iniciar Windows",
    activeOf: (active: number, total: number) => `${active} activos de ${total}`,
    showing: (n: number) => `, mostrando ${n}`,
    topCrash: (program: string, times: number) => ` El programa que más se cerró con error fue ${program} (${times} veces en 30 días).`,
    noBlueScreens: (days: number) => `Ninguna pantalla azul en los últimos ${days} días`,
    noCrashDetail: (top: string) => `Windows no se ha trabado ni apagado solo.${top}`,
    blueScreens: (n: number) => `${n} ${n === 1 ? "pantalla azul" : "pantallas azules"}`,
    unexpectedShutdowns: (n: number) => `${n} ${n === 1 ? "apagado inesperado" : "apagados inesperados"}`,
    problemsTitle: (parts: string[], days: number) => `${parts.join(" y ")} en los últimos ${days} días`,
    notNormal: (top: string) => `Esto no es normal y vale la pena investigarlo.${top}`,
    yourFolders: "Tus carpetas",
    measuredTotal: (size: string) => `${size} sumando las carpetas medidas`,
    largestFiles: "Archivos más grandes",
    unusedFor: (days: number) => ` · sin uso hace ${days} días`,
    timeToInternet: "Tiempo hasta internet",
    failedOf: (fails: number, tries: number) => `${fails} de ${tries} fallaron`,
    average: (ms: number) => `${ms} ms en promedio`,
    failed: "Falló",
    slow: "Lento",
    normal: "Normal",
  },
});

/** MCPs embutidos no OpenDoo cujos resultados viram medidores e listas. Formatos em src-tauri/src/tools.rs. */
const builtinDrawn = new Set(["pc-doctor", "net-probe", "file-scout"]);

function builtinVisuals(name: string, result: unknown): Visual[] {
  if (!result || typeof result !== "object" || "erro" in result) return [];
  const r = result as Record<string, unknown>;
  switch (name) {
    case "pc_overview":
      return overview(r);
    case "pc_startup":
      return startup(r);
    case "pc_stability":
      return stability(r);
    case "files_scan":
      return files(r);
    case "net_ping":
      return ping(r);
    default:
      return [];
  }
}

/** Blocos visuais do resultado de um MCP de verdade, para os MCPs que o OpenDoo sabe desenhar. */
export function mcpVisuals(mcpId: string, name: string, result: unknown): Visual[] {
  if (mcpId === "web-search") return searchVisuals(name, result);
  if (!result || typeof result !== "object" || Array.isArray(result)) return [];
  try {
    if (mcpId === "agenticdisk") return agenticdiskVisuals(name, result as Record<string, unknown>);
    if (mcpId === "open-meteo") return openMeteoVisuals(name, result);
    if (builtinDrawn.has(mcpId)) return builtinVisuals(name, result);
    return [];
  } catch {
    return [];
  }
}

const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object") : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const gb = (v: number) => `${v.toLocaleString(locale(), { maximumFractionDigits: v < 100 ? 1 : 0 })} GB`;
const usedTone = (pct: number): Tone => (pct >= 90 ? "danger" : pct >= 75 ? "warning" : "success");

function overview(r: Record<string, unknown>): Visual[] {
  const x = t();
  const items: Extract<Visual, { type: "meters" }>["items"] = [];
  for (const disk of arr(r.discos)) {
    const free = num(disk.livre_pct);
    const used = Math.max(0, Math.min(100, 100 - free));
    const unit = str(disk.unidade).replace(/\\$/, "");
    items.push({ label: x.disk(unit), percent: used, caption: x.freeOf(gb(num(disk.livre_gb)), gb(num(disk.total_gb))), tone: usedTone(used) });
  }
  const mem = num(r.memoria_em_uso_pct);
  items.splice(Math.min(1, items.length), 0, {
    label: x.memory,
    percent: mem,
    caption: x.memoryInUse(gb(num(r.memoria_em_uso_gb)), gb(num(r.memoria_total_gb))),
    tone: usedTone(mem),
  });
  const out: Visual[] = [{ type: "meters", title: [str(r.sistema), str(r.processador)].filter(Boolean).join(" · ") || x.yourComputerNow, items }];
  const heavy = arr(r.programas_que_mais_usam_memoria).slice(0, 5);
  if (heavy.length) {
    out.push({
      type: "list",
      title: x.heavyNow,
      items: heavy.map(p => {
        const mb = num(p.memoria_mb);
        return { label: programName(str(p.programa)), meta: mb >= 1024 ? gb(mb / 1024) : `${mb.toLocaleString(locale())} MB`, tone: mb >= 4096 ? "warning" : "neutral" };
      }),
    });
  }
  return out;
}

function startup(r: Record<string, unknown>): Visual[] {
  const x = t();
  const active = arr(r.programas).filter(p => p.ativo === true);
  if (!active.length) return [];
  const shown = active.slice(0, 8);
  const more = active.length - shown.length;
  return [
    {
      type: "list",
      title: x.startup,
      caption: `${x.activeOf(active.length, num(r.total) || active.length)}${more > 0 ? x.showing(shown.length) : ""}`,
      items: shown.map(p => ({ label: programName(str(p.programa)) })),
    },
  ];
}

function stability(r: Record<string, unknown>): Visual[] {
  const x = t();
  const bsod = num(r.telas_azuis);
  const shutdowns = num(r.desligamentos_inesperados);
  // `periodo` é texto ("últimos 90 dias", no idioma do Rust): só o número vale, e a frase sai no idioma do app.
  const days = Number(/\d+/.exec(str(r.periodo))?.[0]) || 90;
  const crashes = arr(r.programas_que_mais_fecharam_com_erro_30_dias);
  const top = crashes[0];
  const topText = top ? x.topCrash(str(top.programa), num(top.vezes)) : "";
  if (!bsod && !shutdowns) {
    return [{ type: "verdict", tone: "success", title: x.noBlueScreens(days), detail: x.noCrashDetail(topText) }];
  }
  const parts = [bsod ? x.blueScreens(bsod) : "", shutdowns ? x.unexpectedShutdowns(shutdowns) : ""].filter(Boolean);
  return [{ type: "verdict", tone: bsod ? "danger" : "warning", title: x.problemsTitle(parts, days), detail: x.notNormal(topText) }];
}

/** O Rust devolve o nome das pastas como estão no disco, que no Windows é sempre em inglês, e a temporária com "(TEMP)". */
function files(r: Record<string, unknown>): Visual[] {
  const x = t();
  const folders = arr(r.pastas)
    .map(p => ({ label: folderName(str(p.pasta)), temp: /tempor|\(TEMP\)/i.test(str(p.pasta)), value: num(p.tamanho_gb) }))
    .filter(p => p.value >= 0.1)
    .sort((a, b) => b.value - a.value);
  const out: Visual[] = [];
  if (folders.length) {
    const total = folders.reduce((sum, f) => sum + f.value, 0);
    out.push({
      type: "breakdown",
      title: x.yourFolders,
      caption: x.measuredTotal(gb(total)),
      unit: "GB",
      segments: folders.map(f => ({ label: f.label, value: f.value, tone: f.temp ? "success" : "accent" })),
    });
  }
  const big = arr(r.maiores_arquivos).slice(0, 4);
  if (big.length) {
    out.push({
      type: "list",
      title: x.largestFiles,
      items: big.map(f => {
        const days = num(f.dias_sem_mudar);
        const path = str(f.arquivo);
        return { label: path.split(/[\\/]/).pop() ?? path, meta: `${gb(num(f.tamanho_gb))}${days > 90 ? x.unusedFor(days) : ""}`, tone: days > 365 ? "warning" : "neutral" };
      }),
    });
  }
  return out;
}

function ping(r: Record<string, unknown>): Visual[] {
  const x = t();
  const rows = arr(r.resultados);
  if (!rows.length) return [];
  return [
    {
      type: "list",
      title: x.timeToInternet,
      items: rows.map(row => {
        const fails = num(row.falhas);
        const ms = num(row.media_ms);
        const tone: Tone = fails > 0 ? "danger" : ms > 100 ? "warning" : "success";
        return { label: str(row.destino), meta: fails > 0 ? x.failedOf(fails, num(row.tentativas)) : x.average(ms), badge: fails > 0 ? x.failed : ms > 100 ? x.slow : x.normal, tone };
      }),
    },
  ];
}
