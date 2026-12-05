import type { Tone, Visual } from "@/data/types";
import { agenticdiskVisuals } from "./fromAgenticdisk";
import { openMeteoVisuals } from "./fromOpenMeteo";
import { searchVisuals } from "./fromSearch";
import { programName } from "./names";

/** MCPs embutidos no Doable cujos resultados viram medidores e listas. Formatos em src-tauri/src/tools.rs. */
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

/** Blocos visuais do resultado de um MCP de verdade, para os MCPs que o Doable sabe desenhar. */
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
const gb = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 100 ? 1 : 0 })} GB`;
const usedTone = (pct: number): Tone => (pct >= 90 ? "danger" : pct >= 75 ? "warning" : "success");

function overview(r: Record<string, unknown>): Visual[] {
  const items: Extract<Visual, { type: "meters" }>["items"] = [];
  for (const disk of arr(r.discos)) {
    const free = num(disk.livre_pct);
    const used = Math.max(0, Math.min(100, 100 - free));
    const unit = str(disk.unidade).replace(/\\$/, "");
    items.push({ label: `Disco ${unit}`, percent: used, caption: `${gb(num(disk.livre_gb))} livres de ${gb(num(disk.total_gb))}`, tone: usedTone(used) });
  }
  const mem = num(r.memoria_em_uso_pct);
  items.splice(Math.min(1, items.length), 0, {
    label: "Memória",
    percent: mem,
    caption: `${gb(num(r.memoria_em_uso_gb))} de ${gb(num(r.memoria_total_gb))} em uso`,
    tone: usedTone(mem),
  });
  const out: Visual[] = [{ type: "meters", title: [str(r.sistema), str(r.processador)].filter(Boolean).join(" · ") || "Seu computador agora", items }];
  const heavy = arr(r.programas_que_mais_usam_memoria).slice(0, 5);
  if (heavy.length) {
    out.push({
      type: "list",
      title: "O que mais usa memória agora",
      items: heavy.map(p => {
        const mb = num(p.memoria_mb);
        return { label: programName(str(p.programa)), meta: mb >= 1024 ? gb(mb / 1024) : `${mb.toLocaleString("pt-BR")} MB`, tone: mb >= 4096 ? "warning" : "neutral" };
      }),
    });
  }
  return out;
}

function startup(r: Record<string, unknown>): Visual[] {
  const active = arr(r.programas).filter(p => p.ativo === true);
  if (!active.length) return [];
  const shown = active.slice(0, 8);
  const more = active.length - shown.length;
  return [
    {
      type: "list",
      title: "Abrem junto com o Windows",
      caption: `${active.length} ativos de ${num(r.total) || active.length}${more > 0 ? `, mostrando ${shown.length}` : ""}`,
      items: shown.map(p => ({ label: programName(str(p.programa)) })),
    },
  ];
}

function stability(r: Record<string, unknown>): Visual[] {
  const bsod = num(r.telas_azuis);
  const shutdowns = num(r.desligamentos_inesperados);
  const period = str(r.periodo) || "últimos 90 dias";
  const crashes = arr(r.programas_que_mais_fecharam_com_erro_30_dias);
  const top = crashes[0];
  const topText = top ? ` O programa que mais fechou com erro foi ${str(top.programa)} (${num(top.vezes)} vezes em 30 dias).` : "";
  if (!bsod && !shutdowns) {
    return [{ type: "verdict", tone: "success", title: `Nenhuma tela azul nos ${period}`, detail: `O Windows não travou nem desligou sozinho.${topText}` }];
  }
  const parts = [bsod ? `${bsod} ${bsod === 1 ? "tela azul" : "telas azuis"}` : "", shutdowns ? `${shutdowns} ${shutdowns === 1 ? "desligamento inesperado" : "desligamentos inesperados"}` : ""].filter(Boolean);
  return [{ type: "verdict", tone: bsod ? "danger" : "warning", title: `${parts.join(" e ")} nos ${period}`, detail: `Isso não é normal e vale investigar.${topText}` }];
}

/** O Rust devolve o nome das pastas como estão no disco, que no Windows é sempre em inglês. */
const folderNames: Record<string, string> = { Documents: "Documentos", Downloads: "Downloads", Desktop: "Área de trabalho", Pictures: "Imagens", Videos: "Vídeos", Music: "Música" };

function files(r: Record<string, unknown>): Visual[] {
  const folders = arr(r.pastas)
    .map(p => ({ label: folderNames[str(p.pasta)] ?? str(p.pasta), value: num(p.tamanho_gb) }))
    .filter(p => p.value >= 0.1)
    .sort((a, b) => b.value - a.value);
  const out: Visual[] = [];
  if (folders.length) {
    const total = folders.reduce((sum, f) => sum + f.value, 0);
    out.push({
      type: "breakdown",
      title: "Suas pastas",
      caption: `${gb(total)} somando as pastas medidas`,
      unit: "GB",
      segments: folders.map(f => ({ label: f.label, value: f.value, tone: /tempor/i.test(f.label) ? "success" : "accent" })),
    });
  }
  const big = arr(r.maiores_arquivos).slice(0, 4);
  if (big.length) {
    out.push({
      type: "list",
      title: "Maiores arquivos",
      items: big.map(f => {
        const days = num(f.dias_sem_mudar);
        const path = str(f.arquivo);
        return { label: path.split(/[\\/]/).pop() ?? path, meta: `${gb(num(f.tamanho_gb))}${days > 90 ? ` · sem uso há ${days} dias` : ""}`, tone: days > 365 ? "warning" : "neutral" };
      }),
    });
  }
  return out;
}

function ping(r: Record<string, unknown>): Visual[] {
  const rows = arr(r.resultados);
  if (!rows.length) return [];
  return [
    {
      type: "list",
      title: "Tempo até a internet",
      items: rows.map(row => {
        const fails = num(row.falhas);
        const ms = num(row.media_ms);
        const tone: Tone = fails > 0 ? "danger" : ms > 100 ? "warning" : "success";
        return { label: str(row.destino), meta: fails > 0 ? `${fails} de ${num(row.tentativas)} falharam` : `${ms} ms em média`, badge: fails > 0 ? "Falhou" : ms > 100 ? "Lento" : "Normal", tone };
      }),
    },
  ];
}
