import type { Tone, Visual } from "@/data/types";
import { appName, consentNotes, programName } from "./names";

/**
 * Blocos visuais montados do JSON do agenticdisk (pc_overview, pc_plan, pc_disk, pc_preview, pc_clean_preview,
 * pc_inspect, pc_history, pc_explain; pc_rules e pc_goals não viram quadro). Os textos
 * dele vêm em inglês: os nomes conhecidos ganham uma versão em português, o resto aparece como veio.
 */
export function agenticdiskVisuals(name: string, r: Record<string, unknown>): Visual[] {
  switch (name) {
    case "pc_overview":
      return overview(r);
    case "pc_plan":
      return plan(r);
    case "pc_disk":
      return disk(r);
    case "pc_preview":
      return preview(r);
    case "pc_clean_preview":
      return cleanPreview(r);
    case "pc_inspect":
      return inspect(r);
    case "pc_history":
      return history(r);
    case "pc_explain":
      return explain(r);
    default:
      return [];
  }
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object") : []);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** "58.9G", "915M", "392B" ou bytes inteiros (opção `bytes`) em GB. */
function toGb(v: unknown): number {
  if (typeof v === "number") return v / 1024 ** 3;
  const m = /^\s*([\d.]+)\s*([BKMGT])?/i.exec(str(v));
  if (!m) return 0;
  const power = { B: 0, K: 1, M: 2, G: 3, T: 4 }[(m[2] ?? "B").toUpperCase() as "B"] ?? 0;
  return (Number(m[1]) * 1024 ** power) / 1024 ** 3;
}

const size = (gb: number) => {
  if (gb >= 1) return `${gb.toLocaleString("pt-BR", { maximumFractionDigits: gb < 100 ? 1 : 0 })} GB`;
  const mb = gb * 1024;
  return mb >= 1 ? `${Math.round(mb).toLocaleString("pt-BR")} MB` : "menos de 1 MB";
};
const usedTone = (pct: number): Tone => (pct >= 90 ? "danger" : pct >= 75 ? "warning" : "success");

/** Nomes em português para o que o agenticdisk encontra com mais frequência. */
const names: [RegExp, string][] = [
  [/docker/i, "Dados do Docker"],
  [/wsl/i, "Disco do Linux (WSL)"],
  [/hugging ?face/i, "Modelos do Hugging Face"],
  [/go module/i, "Módulos do Go"],
  [/go build/i, "Cache de compilação do Go"],
  [/yarn/i, "Cache do Yarn"],
  [/npm package|npm cache/i, "Cache do npm"],
  [/pnpm/i, "Cache do pnpm"],
  [/pip /i, "Cache do pip"],
  [/cargo/i, "Downloads do Cargo"],
  [/rust build/i, "Compilações de projetos Rust"],
  [/node_modules|npm\/pnpm\/yarn dependencies/i, "Dependências de projetos JavaScript"],
  [/playwright/i, "Navegadores do Playwright"],
  [/chromium|browser .*cache/i, "Cache dos navegadores"],
  [/firefox/i, "Cache do Firefox"],
  [/temp files|temporary/i, "Arquivos temporários"],
  [/spotify/i, "Cache do Spotify"],
  [/recycle bin/i, "Lixeira"],
  [/electron/i, "Cache de apps (VS Code, Discord, Slack, Teams)"],
  [/gradle/i, "Cache do Gradle"],
  [/windows update/i, "Atualizações do Windows já baixadas"],
  [/delivery optimization/i, "Otimização de entrega do Windows"],
  [/nvidia shader/i, "Cache de gráficos da NVIDIA"],
  [/amd shader|directx shader/i, "Cache de gráficos"],
  [/steam/i, "Cache de gráficos do Steam"],
  [/downloads folder/i, "Pasta Downloads"],
  [/crash dump|memory dump/i, "Relatórios de travamento"],
  [/thumbnail/i, "Miniaturas do Windows"],
  [/virtual ?env|venv/i, "Ambientes virtuais do Python"],
  [/conda/i, "Pacotes do Conda"],
  [/nuget/i, "Cache do NuGet"],
  [/maven/i, "Cache do Maven"],
  [/visual studio/i, "Cache do Visual Studio"],
  [/android/i, "Arquivos do Android SDK"],
  [/unity/i, "Cache do Unity"],
  [/windows\.old|previous windows/i, "Instalação antiga do Windows"],
  [/hibernat/i, "Arquivo de hibernação"],
  [/log files|logs\b/i, "Arquivos de registro"],
];

const ptName = (title: string) => names.find(([re]) => re.test(title))?.[1] ?? title;

const safety: Record<string, { badge: string; tone: Tone }> = {
  safe: { badge: "Seguro", tone: "success" },
  caution: { badge: "Com cuidado", tone: "warning" },
  manual: { badge: "Você decide", tone: "neutral" },
};

const folderNames: Record<string, string> = { Documents: "Documentos", Downloads: "Downloads", Desktop: "Área de trabalho", Pictures: "Imagens", Videos: "Vídeos", Music: "Música" };
const baseName = (path: string) => {
  const name = path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
  return folderNames[name] ?? name;
};

function overview(r: Record<string, unknown>): Visual[] {
  const sections = obj(r.sections);
  const system = obj(sections.system);
  const items: Extract<Visual, { type: "meters" }>["items"] = [];
  for (const v of arr(system.volumes)) {
    const used = Math.max(0, Math.min(100, 100 - num(v.free_pct)));
    items.push({ label: `Disco ${str(v.mount).replace(/\\$/, "")}`, percent: used, caption: `${size(toGb(v.free))} livres de ${size(toGb(v.size))}`, tone: usedTone(used) });
  }
  const memory = obj(system.memory);
  if (memory.used_pct !== undefined) {
    const used = num(memory.used_pct);
    items.push({ label: "Memória", percent: used, caption: `${size(toGb(memory.total))} no total`, tone: usedTone(used) });
  }
  const out: Visual[] = [];
  if (items.length) out.push({ type: "meters", title: str(system.cpu) || "Seu computador agora", items });
  out.push(...stability(obj(sections.stability)));
  const cleanup = obj(sections.cleanup);
  const safe = toGb(cleanup.safe);
  const caution = toGb(cleanup.caution);
  if (safe + caution >= 0.5) {
    out.push({
      type: "breakdown",
      title: "Espaço que dá para liberar",
      caption: `${size(safe + caution)} no total`,
      unit: "GB",
      segments: [
        { label: "Seguro de limpar", value: Math.round(safe * 10) / 10, tone: "success" },
        { label: "Precisa da sua decisão", value: Math.round(caution * 10) / 10, tone: "warning" },
      ].filter(s => s.value > 0) as Extract<Visual, { type: "breakdown" }>["segments"],
    });
  }
  return out;
}

function stability(s: Record<string, unknown>): Visual[] {
  if (s.bluescreens === undefined) return [];
  const bsod = num(s.bluescreens);
  const unclean = num(s.unclean_restarts_without_bluescreen);
  const days = num(s.window_days) || 90;
  if (!bsod && !unclean) return [{ type: "verdict", tone: "success", title: `Nenhuma tela azul nos últimos ${days} dias`, detail: "O Windows não travou nem desligou sozinho." }];
  const parts = [bsod ? `${bsod} ${bsod === 1 ? "tela azul" : "telas azuis"}` : "", unclean ? `${unclean} ${unclean === 1 ? "desligamento inesperado" : "desligamentos inesperados"}` : ""].filter(Boolean);
  const last = str(arr(s.crashes)[0]?.date);
  const lastText = last ? ` A última tela azul foi em ${new Date(`${last}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}.` : "";
  return [{ type: "verdict", tone: bsod ? "danger" : "warning", title: `${parts.join(" e ")} nos últimos ${days} dias`, detail: `Isso não é normal e vale investigar.${lastText}` }, ...crashMonths(s), ...bootFailures(s)];
}

/**
 * Uma área inspecionada: estabilidade tem quadros próprios; segurança mostra o antivírus; drivers mostra a idade dos
 * principais; o resto, os achados.
 */
function inspect(r: Record<string, unknown>): Visual[] {
  const sections = obj(r.sections);
  if (sections.stability) return stability(obj(sections.stability));
  const out: Visual[] = [];
  if (sections.security) out.push(...defender(obj(obj(sections.security).defender)));
  out.push(...findingsList(r));
  if (sections.drivers) out.push(...driverAges(obj(sections.drivers)));
  return out;
}

/** As classes de driver que a pessoa reconhece e costuma atualizar, na ordem em que importam. */
const driverClasses: Record<string, string> = { DISPLAY: "Vídeo", NET: "Rede", MEDIA: "Áudio", BLUETOOTH: "Bluetooth" };
const driverClassOrder = Object.keys(driverClasses);

/** Vídeo, rede, áudio e Bluetooth com versão e idade (só com `full`). Virtuais (VPN, Steam, Parsec) ficam de fora. */
function driverAges(d: Record<string, unknown>): Visual[] {
  const now = Date.now();
  const virtual = /virtual|tunnel|tap-windows|vpn|streaming|emulat|wan miniport/i;
  const rows = arr(d.third_party)
    .filter(x => driverClasses[str(x.class)] && !virtual.test(str(x.device)))
    .map(x => ({ x, months: Math.floor((now - new Date(`${str(x.date)}T12:00:00`).getTime()) / (30.4 * 86_400_000)) }))
    .filter(({ months }) => Number.isFinite(months))
    .sort((a, b) => driverClassOrder.indexOf(str(a.x.class)) - driverClassOrder.indexOf(str(b.x.class)) || b.months - a.months)
    .slice(0, 6);
  if (!rows.length) return [];
  return [
    {
      type: "list",
      title: "Drivers principais",
      caption: "Versão instalada e há quanto tempo ela saiu",
      items: rows.map(({ x, months }) => ({
        label: `${driverClasses[str(x.class)]}: ${str(x.device).replace(/\((R|TM)\)/g, "").replace(/\s+/g, " ").trim()}`,
        meta: `Versão ${str(x.version)}, ${months < 1 ? "deste mês" : months < 12 ? `de ${months} ${months === 1 ? "mês" : "meses"} atrás` : `de ${Math.floor(months / 12)} ${months < 24 ? "ano" : "anos"} atrás`}`,
        badge: months >= 12 ? "Antigo" : "Recente",
        tone: months >= 24 ? "warning" : months >= 12 ? "neutral" : "success",
      })),
    },
  ];
}

function defender(d: Record<string, unknown>): Visual[] {
  if (d.antivirus === undefined) return [];
  const on = d.antivirus === true && d.realtime === true;
  const scan = num(d.quick_scan_age_days);
  const sig = num(d.signature_age_days);
  const detail = [scan === 0 ? "Verificação rápida feita hoje" : `Última verificação rápida há ${scan} dias`, sig <= 1 ? "proteção atualizada" : `proteção de ${sig} dias atrás`, d.tamper_protection ? "proteção contra alterações ligada" : ""].filter(Boolean).join(", ");
  return [{ type: "verdict", tone: on ? (sig > 7 ? "warning" : "success") : "danger", title: on ? "Antivírus do Windows ligado" : "Antivírus do Windows desligado", detail: `${detail}.` }];
}

const severity: Record<string, { badge: string; tone: Tone; rank: number }> = {
  critical: { badge: "Grave", tone: "danger", rank: 0 },
  high: { badge: "Grave", tone: "danger", rank: 1 },
  medium: { badge: "Atenção", tone: "warning", rank: 2 },
  low: { badge: "Leve", tone: "neutral", rank: 3 },
};

function findingsList(r: Record<string, unknown>): Visual[] {
  const rows = arr(r.findings)
    .filter(f => severity[str(f.severity)])
    .sort((a, b) => severity[str(a.severity)].rank - severity[str(b.severity)].rank)
    .slice(0, 6)
    .map(f => {
      const sev = severity[str(f.severity)];
      const gb = toGb(f.reclaim ?? f.size);
      return { label: describe(str(f.title)).label, meta: gb >= 0.1 ? size(gb) : undefined, badge: sev.badge, tone: sev.tone };
    });
  return rows.length ? [{ type: "list", title: "O que achei", items: rows }] : [];
}

/** O que os códigos de tela azul mais comuns querem dizer, em uma frase. */
const stopCodes: Record<string, string> = {
  "0x133": "um driver travou o processador",
  "0x9f": "um driver não respondeu ao ligar ou desligar",
  "0x124": "erro de hardware (processador, memória ou energia)",
  "0x1a": "problema na memória RAM",
  "0x3b": "um driver ou programa do sistema falhou",
  "0xd1": "um driver acessou memória que não podia",
  "0xa": "um driver acessou memória que não podia",
  "0x50": "falha ao ler a memória",
  "0x7e": "um driver do sistema falhou",
  "0xef": "um processo essencial do Windows parou",
  "0x139": "um driver corrompeu dados do sistema",
  "0x116": "a placa de vídeo parou de responder",
  "0x119": "a placa de vídeo parou de responder",
};

/** Telas azuis por mês, do mês mais antigo da janela até o atual (meses sem nenhuma aparecem vazios). */
function crashMonths(s: Record<string, unknown>): Visual[] {
  const dates = arr(s.crashes)
    .map(c => new Date(`${str(c.date)}T12:00:00`))
    .filter(d => !Number.isNaN(d.getTime()));
  if (dates.length < 2) return [];
  const now = new Date();
  const months = Math.max(1, Math.ceil((num(s.window_days) || 90) / 30));
  const items: Extract<Visual, { type: "bars" }>["items"] = [];
  for (let i = months; i >= 0; i--) {
    const m = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = dates.filter(d => d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth()).length;
    items.push({ label: m.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), value, tone: "danger" });
  }
  const codes = new Set(arr(s.crashes).map(c => str(c.code)));
  const only = [...codes][0];
  const caption = codes.size === 1 ? `Todas com o mesmo erro: ${stopCodes[only.toLowerCase()] ?? `código ${only}`}` : `${codes.size} erros diferentes`;
  return [{ type: "bars", title: "Telas azuis por mês", caption, items }];
}

/** Serviços que falharam ao iniciar: { nome: [vezes, "AAAA-MM-DD"] }. */
function bootFailures(s: Record<string, unknown>): Visual[] {
  const entries = Object.entries(obj(s.boot_service_failures))
    .map(([name, v]) => ({ name: name.replace(/\(R\)|\(TM\)/g, "").replace(/\s+/g, " ").trim(), count: Array.isArray(v) ? num(v[0]) : 0, last: Array.isArray(v) ? str(v[1]) : "" }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  if (!entries.length) return [];
  return [
    {
      type: "list",
      title: "Serviços que falham ao ligar o Windows",
      items: entries.map(e => ({
        label: e.name,
        meta: [`${e.count} ${e.count === 1 ? "vez" : "vezes"}`, e.last ? `a última em ${new Date(`${e.last}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}` : ""].filter(Boolean).join(", "),
        tone: e.count >= 10 ? "warning" : "neutral",
      })),
    },
  ];
}

/** Uma ação do plano (ou um grupo, com `items` por pasta) vira uma linha com tamanho e quão seguro é. */
/** Ajustes do Windows que os planos de privacidade, programas e segurança oferecem. */
const settingNames: [RegExp, string][] = [
  [/silently installs promoted|promoted apps/i, "Windows instala apps promovidos sozinho (Candy Crush, TikTok)"],
  [/promotional recommendations/i, "Recomendações promocionais no Iniciar"],
  [/suggested apps|ads in start/i, "Apps sugeridos e anúncios no Iniciar"],
  [/tips, tricks|suggestions notifications/i, "Notificações de dicas e sugestões"],
  [/activity history/i, "Histórico de atividades enviado à Microsoft"],
  [/telemetry|diagtrack/i, "Serviço de telemetria da Microsoft"],
  [/bing/i, "Pesquisa do Iniciar enviada ao Bing"],
  [/lock screen/i, "Dicas e anúncios na tela de bloqueio"],
  [/settings app/i, "Sugestões no app Configurações"],
  [/asks for feedback/i, "Pedidos de opinião do Windows"],
  [/inking|typing personalization/i, "Coleta do que você escreve e digita"],
  [/advertising id/i, "Identificador de anúncios"],
  [/location access/i, "Acesso à localização liberado para todos os apps"],
  [/vulnerable driver blocklist/i, "Bloqueio de drivers vulneráveis desligado"],
  [/smartscreen/i, "SmartScreen desligado"],
  [/firewall/i, "Firewall do Windows desligado"],
  [/real-?time protection/i, "Proteção em tempo real desligada"],
  [/uac|user account control/i, "Controle de conta de usuário desligado"],
  [/game mode/i, "Modo de jogo"],
  [/game ?dvr|game bar capture|background recording/i, "Gravação de jogo em segundo plano"],
  [/power plan|high performance/i, "Plano de energia"],
  [/hardware-accelerated gpu|hags/i, "Agendamento de GPU por hardware"],
  [/mouse acceleration|enhance pointer/i, "Aceleração do mouse"],
];

/** Nome em português de uma ação de plano, e o grupo em que ela entra. */
function describe(title: string): { label: string; group: string } {
  const startup = /^Launches at sign-in:\s*(.+)$/i.exec(title);
  if (startup) return { label: programName(startup[1]), group: "Abrem junto com o Windows" };
  const optional = /^Optional app:\s*\S+\s*\((.+)\)$/i.exec(title);
  if (optional) return { label: appName(optional[1]), group: "Apps que vieram com o Windows" };
  const bloat = /^(\d+) preinstalled apps nobody asked for/i.exec(title);
  if (bloat) return { label: `${bloat[1]} apps pré-instalados que quase ninguém usa`, group: "Apps que vieram com o Windows" };
  const orphan = /^Driver service '(.+)' points to a file that no longer exists/i.exec(title);
  if (orphan) return { label: `Driver esquecido de um programa desinstalado (${orphan[1]})`, group: "Drivers esquecidos" };
  const gpuAge = /^(.+) driver is (\d+) months old/i.exec(title);
  if (gpuAge) return { label: `Driver de vídeo ${gpuAge[1]} com ${gpuAge[2]} meses`, group: "Outros" };
  const device = /^(.+?):\s*(device cannot start|not present or not working|.*\(code \d+\))/i.exec(title);
  if (device) return { label: device[1], group: "Dispositivos com problema" };
  const bsod = /^(\d+) blue screens? in the last (\d+) days/i.exec(title);
  if (bsod) return { label: `Descobrir a causa das ${bsod[1]} telas azuis dos últimos ${bsod[2]} dias`, group: "Outros" };
  const lowSpace = /^Volume (\S+?)\\? is low on space: ([\d.]+[KMGT]) free of ([\d.]+[KMGT])/i.exec(title);
  if (lowSpace) return { label: `Disco ${lowSpace[1]} com pouco espaço: ${size(toGb(lowSpace[2]))} livres de ${size(toGb(lowSpace[3]))}`, group: "Outros" };
  const setting = settingNames.find(([re]) => re.test(title));
  if (setting) return { label: setting[1], group: "Ajustes do Windows" };
  return { label: ptName(title), group: "Outros" };
}

/** Os ajustes do Windows ganham um título que diz o que fazer com eles, conforme o objetivo do plano. */
const groupTitle = (goal: string, group: string) =>
  group === "Outros" ? "Outras sugestões" : group !== "Ajustes do Windows" ? group : goal === "privacy" ? "O que dá para desligar" : goal === "security" ? "O que corrigir" : goal === "gaming" ? "Ajustes para jogos" : group;

const groupOrder = ["Ajustes do Windows", "Apps que vieram com o Windows", "Abrem junto com o Windows", "Dispositivos com problema", "Drivers esquecidos", "Outros"];

const undoText = (undo: string) => (/journal/i.test(undo) ? "dá para desfazer" : /reinstall/i.test(undo) ? "dá para reinstalar" : /regenerat/i.test(undo) ? "volta sozinho" : "");

function planRow(a: Record<string, unknown>) {
  const gb = toGb(a.reclaim ?? a.size);
  const s = safety[str(a.safety)];
  const group = arr(a.items).length;
  const meta = [size(gb), group > 1 ? `${group} pastas` : "", a.admin ? "precisa de administrador" : ""].filter(Boolean).join(" · ");
  return { gb, row: { label: ptName(str(a.title)), meta, badge: s?.badge, tone: s?.tone } };
}

/** Avisos do plano que só a pessoa resolve, quando dizem algo concreto sobre este PC. */
function advice(r: Record<string, unknown>): Visual[] {
  const out: Visual[] = [];
  for (const a of arr(r.advice)) {
    const title = str(a.title);
    const memory = /Memory is (\d+)% used \(([\d.]+G) of ([\d.]+G)\)/i.exec(title);
    if (memory) {
      const pct = Number(memory[1]);
      out.push({ type: "meters", title: "Memória agora", items: [{ label: "Memória em uso", percent: pct, caption: `${size(toGb(memory[2]))} de ${size(toGb(memory[3]))}`, tone: usedTone(pct) }] });
      continue;
    }
    const driver = /^(.+?) driver is (\d+) months old/i.exec(title);
    if (driver) {
      out.push({ type: "verdict", tone: "warning", title: `Driver de vídeo com ${driver[2]} meses sem atualizar`, detail: `${driver[1].replace(/\(TM\)|\(R\)/g, "").trim()}. Drivers antigos de vídeo costumam causar travamentos e queda de desempenho em jogos.` });
      continue;
    }
    const services = /^(\d+) services failed/i.exec(title);
    if (services) out.push({ type: "verdict", tone: "warning", title: `${services[1]} serviços falharam ao iniciar o Windows`, detail: "Programas que tentam abrir junto com o sistema e não conseguem. Vale ver se eles ainda são usados." });
  }
  return out;
}

function plan(r: Record<string, unknown>): Visual[] {
  const actions = arr(r.actions);
  const goal = str(r.goal);
  if (goal && goal !== "space") return goalPlan(r, actions);
  if (!actions.length) return [];
  const rows = actions.map(planRow).sort((a, b) => b.gb - a.gb);
  const shown = rows.slice(0, 8);
  const summary = obj(r.summary);
  const total = toGb(summary.total_reclaim_if_all_approved) || rows.reduce((sum, x) => sum + x.gb, 0);
  const safeTotal = toGb(summary.safe_batch_reclaim);
  const caption = [`${size(total)} no total`, safeTotal ? `${size(safeTotal)} seguros` : "", rows.length > shown.length ? `mostrando ${shown.length} de ${rows.length}` : ""].filter(Boolean).join(" · ");
  return [{ type: "list", title: "O que dá para liberar", caption, items: shown.map(x => x.row) }];
}

/** Planos sem espaço em disco (privacidade, programas, segurança, velocidade, jogos): uma lista por tipo de ajuste. */
function goalPlan(r: Record<string, unknown>, actions: Record<string, unknown>[]): Visual[] {
  const out: Visual[] = [...advice(r)];
  if (!actions.length) {
    if (str(r.goal) === "security") out.push({ type: "verdict", tone: "success", title: "Nada para corrigir na segurança", detail: "O Windows está com as proteções principais ligadas." });
    return out;
  }
  type Row = Extract<Visual, { type: "list" }>["items"][number] & { parts: string[] };
  const groups = new Map<string, Row[]>();
  for (const a of actions) {
    const { label, group } = describe(str(a.title));
    const s = safety[str(a.safety)];
    const parts = [undoText(str(a.undo)), a.admin ? "precisa de administrador" : ""].filter(Boolean);
    const items = groups.get(group) ?? [];
    items.push({ label, parts, badge: s?.badge, tone: s?.tone });
    groups.set(group, items);
  }
  for (const group of groupOrder) {
    const items = groups.get(group);
    if (!items?.length) continue;
    // O que vale para todas as linhas ("dá para desfazer") sai das linhas e vai para a legenda.
    const shared = items[0].parts.filter(part => items.every(i => i.parts.includes(part)));
    const rows = items.map(({ parts, ...row }) => {
      const own = parts.filter(part => !shared.includes(part)).join(" · ");
      return { ...row, meta: own ? own[0].toUpperCase() + own.slice(1) : undefined };
    });
    const shown = rows.slice(0, 6);
    const count = `${items.length} ${items.length === 1 ? "item" : "itens"}`;
    const caption = [items.length > shown.length ? `${count}, mostrando ${shown.length}` : count, ...shared].join(" · ");
    out.push({ type: "list", title: groupTitle(str(r.goal), group), caption, items: shown });
  }
  return out;
}

const goalNames: Record<string, string> = { space: "Limpeza do disco", privacy: "Privacidade", debloat: "Apps e inicialização", security: "Segurança", speed: "Velocidade", gaming: "Jogos", stability: "Estabilidade", all: "Ajustes gerais" };

function history(r: Record<string, unknown>): Visual[] {
  const runs = arr(r.runs).slice(0, 8);
  if (!runs.length) return [{ type: "verdict", tone: "neutral", title: "Nenhuma mudança feita ainda", detail: "Quando você aprovar uma mudança, ela aparece aqui e, se der, pode ser desfeita." }];
  return [
    {
      type: "list",
      title: "Mudanças já feitas",
      items: runs.map(run => {
        const goal = goalNames[str(run.plan).split("-")[0]] ?? "Mudança";
        const when = new Date(num(run.created) * 1000).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
        const count = Array.isArray(run.actions) ? run.actions.length : 0;
        const state: { badge: string; tone: Tone } = run.undone ? { badge: "Desfeita", tone: "neutral" } : run.undoable ? { badge: "Dá para desfazer", tone: "success" } : { badge: "Definitiva", tone: "neutral" };
        return { label: goal, meta: `${when} · ${count} ${count === 1 ? "item" : "itens"}`, ...state };
      }),
    },
  ];
}

function explain(r: Record<string, unknown>): Visual[] {
  if (r.exists === false) return [{ type: "verdict", tone: "neutral", title: "Esse caminho não existe", detail: "Confira se o nome está certo." }];
  const verdict = str(r.verdict);
  const rule = obj(r.rule);
  const name = baseName(str(r.path));
  const gb = toGb(r.size);
  const idle = num(r.idle_days);
  const tone: Tone = r.protected || /protected|never|do not/i.test(verdict) ? "danger" : /safe/i.test(verdict) ? "success" : "warning";
  const title = tone === "success" ? `Dá para apagar o que tem em ${name}` : tone === "danger" ? `Não apague ${name}` : `${name}: confira antes de apagar`;
  const what = rule.what ? ptName(str(rule.what)) : "";
  const used = idle === 0 ? "mudou hoje" : idle > 30 ? `sem mudanças há ${idle} dias` : `mudou há ${idle} dias`;
  const detail = [what && what !== str(rule.what) ? what : "", gb ? `ocupa ${size(gb)}` : "", used].filter(Boolean).join(" · ");
  const out: Visual[] = [{ type: "verdict", tone, title, detail: detail ? detail[0].toUpperCase() + detail.slice(1) : verdict }];
  const largest = arr(r.largest)
    .map(c => ({ label: baseName(str(c.path)), value: Math.round(toGb(c.size) * 10) / 10 }))
    .filter(c => c.value >= 0.05)
    .slice(0, 5);
  if (largest.length >= 2) {
    // As porcentagens contam a pasta inteira: o que não está entre as maiores entra como "Outros".
    const rest = Math.round((gb - largest.reduce((sum, c) => sum + c.value, 0)) * 10) / 10;
    const segments: Extract<Visual, { type: "breakdown" }>["segments"] = largest.map(c => ({ label: c.label, value: c.value, tone: "accent" }));
    if (rest >= 0.1) segments.push({ label: "Outros", value: rest, tone: "neutral" });
    out.push({ type: "breakdown", title: "O que tem dentro", caption: `${size(gb)} no total`, unit: "GB", segments });
  }
  return out;
}

function disk(r: Record<string, unknown>): Visual[] {
  const section = obj(obj(r.sections).disk);
  const tree = obj(section.tree);
  const out: Visual[] = [];
  const subs = arr(tree.sub)
    .map(s => ({ label: baseName(str(s.path)), value: toGb(s.size) }))
    .filter(s => s.value >= 0.05)
    .sort((a, b) => b.value - a.value);
  if (subs.length) {
    const top = subs.slice(0, 6);
    const rest = subs.slice(6).reduce((sum, s) => sum + s.value, 0);
    const segments: Extract<Visual, { type: "breakdown" }>["segments"] = top.map(s => ({ label: s.label, value: Math.round(s.value * 10) / 10, tone: "accent" }));
    if (rest >= 0.1) segments.push({ label: "Outras pastas", value: Math.round(rest * 10) / 10, tone: "neutral" });
    out.push({ type: "breakdown", title: `O que ocupa ${baseName(str(section.root || tree.path)) || "o disco"}`, caption: `${size(toGb(section.size ?? tree.size))} no total`, unit: "GB", segments });
  }
  const findings = arr(r.findings)
    .map(f => {
      const gb = toGb(f.reclaim ?? f.size);
      const s = safety[str(obj(f.fix).safety)];
      return { gb, row: { label: ptName(str(f.title)), meta: size(gb), badge: s?.badge, tone: s?.tone } };
    })
    .filter(f => f.gb >= 0.1)
    .sort((a, b) => b.gb - a.gb)
    .slice(0, 6);
  if (findings.length) out.push({ type: "list", title: "Onde dá para liberar", items: findings.map(f => f.row) });
  return out;
}

/** Quanto uma linha da prévia libera: o que a limpeza mediu (`freed`) ou o tamanho da pasta de compilação. */
const previewGb = (p: Record<string, unknown>) => {
  const detail = obj(p.detail);
  return toGb(detail.freed ?? detail.size ?? p.reclaim ?? p.size);
};

function preview(r: Record<string, unknown>): Visual[] {
  const items = arr(r.preview);
  if (!items.length) return [];
  const rows = items.map(p => {
    const gb = previewGb(p);
    const s = safety[str(p.safety)];
    return { gb, row: { label: describe(str(p.title)).label, meta: gb ? `Libera ${size(gb)}` : undefined, badge: s?.badge, tone: s?.tone } };
  });
  const total = rows.reduce((sum, x) => sum + x.gb, 0);
  return [{ type: "list", title: "O que vai mudar", caption: total ? `${size(total)} no total` : undefined, items: rows.map(x => x.row) }];
}

/** pc_clean_preview: o que esvaziar cada pasta conhecida liberaria, sem apagar nada. */
function cleanPreview(r: Record<string, unknown>): Visual[] {
  const report = obj(r.result);
  const rows = arr(report.items)
    .map(i => {
      const gb = toGb(i.freed);
      const notes = [i.kept ? "guarda os arquivos recentes" : "", i.skipped ? "parte está em uso" : ""].filter(Boolean).join(" · ");
      return { gb, row: { label: baseName(str(i.path)) || str(i.rule), meta: [gb ? `Libera ${size(gb)}` : "Nada a liberar", notes].filter(Boolean).join(" · ") } };
    })
    .sort((a, b) => b.gb - a.gb)
    .slice(0, 8);
  if (!rows.length) return [];
  const total = toGb(report.freed) || rows.reduce((sum, x) => sum + x.gb, 0);
  return [{ type: "list", title: "Quanto a limpeza libera", caption: total ? `${size(total)} no total, nada foi apagado ainda` : undefined, items: rows.map(x => x.row) }];
}

/**
 * O pedido de confirmação de um pc_apply, em português, montado das linhas da prévia daquele token. O texto original
 * do agenticdisk (`confirm`, em inglês) continua no resultado da prévia, no detalhe técnico do passo.
 */
export function previewApproval(r: Record<string, unknown>): { title: string; detail: string; items: { label: string; meta?: string }[] } | null {
  const lines = arr(r.preview);
  if (!lines.length) return null;
  let total = 0;
  let script = false;
  const items = lines.slice(0, 20).map(p => {
    const gb = previewGb(p);
    total += gb;
    const byUser = /script/i.test(str(p.runs));
    script ||= byUser;
    const parts = [
      gb ? `libera ${size(gb)}` : "",
      safety[str(p.safety)]?.badge.toLowerCase() ?? "",
      consentNotes[str(p.consent)] ?? "",
      byUser ? "você roda o script como administrador" : "",
      obj(p.detail).refused ? "não dá para fazer, fica de fora" : "",
    ].filter(Boolean);
    const meta = parts.join(" · ");
    const { label, group } = describe(str(p.title));
    // O nome sozinho ("Discord") não diz o que vai acontecer com ele.
    const action = group === "Abrem junto com o Windows" ? `${label} deixa de abrir junto com o Windows` : group === "Apps que vieram com o Windows" ? `Remover ${label}` : label;
    return { label: action, meta: meta ? meta[0].toUpperCase() + meta.slice(1) : undefined };
  });
  const count = lines.length === 1 ? "1 mudança" : `${lines.length} mudanças`;
  const title = total >= 0.01 ? `Fazer ${count} e liberar ${size(total)}?` : `Fazer ${count} no seu computador?`;
  const detail = [
    "Só o que está na lista é alterado. Seus documentos e arquivos pessoais nunca são apagados.",
    script ? "Os itens que precisam de administrador não rodam agora: viram um script para você revisar e rodar." : "",
    lines.length > items.length ? `Mostrando ${items.length} de ${lines.length} itens.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { title, detail, items };
}
