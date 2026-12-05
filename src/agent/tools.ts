import { mcpById } from "@/data/catalog";
import type { Action, Mcp } from "@/data/types";
import { texts } from "@/i18n";
import type { ApprovalScope } from "@/state/types";
import type { McpTool, ToolDef } from "./bridge";
import { mcpInfo } from "./mcps";

const t = texts({
  en: {
    passwordCheck:
      "Asks the person for the password in a protected OpenDoo box and checks it on Have I Been Pwned using k-anonymity. Returns only how many times it appeared in data leaks; you never see the password. Don't ask for the password in the chat.",
    listInstalledLabel: "Checking the tools",
    installLabel: "Setting up a tool",
    suggestLabel: "Picking OpenDoo actions",
    passwordLabel: "Checking the password against data leaks",
    listInstalled: "Lists the MCPs already installed in OpenDoo.",
    install: "Installs an MCP. Community ones only with the user's permission. Its tools become available on the next round.",
    oneOf: (ids: string) => `One of: ${ids}`,
    suggest: "Shows the user buttons for OpenDoo actions that solve the request. Use only ids from the system list.",
    suggestIds: "Action ids, at most 3",
    andMore: (n: number) => `And ${n} more ${n === 1 ? "item" : "items"}`,
    recycleTitle: (n: number) => `Move ${n === 1 ? "1 file" : `${n} files`} to the Recycle Bin`,
    recycleDetail: "You can restore them from the Windows Recycle Bin.",
    recycleSame: "send files to the Recycle Bin",
    destination: (target: string) => `Destination: ${target || "not given"}.`,
    originals: 'The originals stay where they are. Nothing is deleted or replaced: anything already there with different content gets " (2)" added to its name.',
    wholeFolders: (n: number) => `${n === 1 ? "One source is a whole folder" : `${n} sources are whole folders`}: everything inside is copied, including subfolders.`,
    copyTitle: (n: number, target: string) => `Copy ${n === 1 ? "1 item" : `${n} items`}${target ? ` to ${target}` : ""}`,
    folder: (name: string) => `Folder ${name}`,
    folderMeta: (path: string) => `${path} · copies everything inside`,
    copySame: "copy files",
    printerTitle: "Clear the print queue",
    printerDetail: (printer: string) => `The stuck documents${printer ? ` on ${printer}` : ""} will be cancelled. You can send them to print again.`,
    at: " at ",
    weekly: "every week",
    monthly: "every month",
    yearly: "every year",
    reminderTitle: "Create a reminder",
    reminderDetail: "OpenDoo saves a calendar file (.ics) and opens it in your calendar. Nothing is sent to the internet.",
    reminder: "Reminder",
    reminderSame: "create reminders",
    visitTitle: "Visit the link's website",
    visitDetail: "OpenDoo will contact this address to look at the site. Nothing is downloaded or installed, but the site may record that the link was opened.",
    moveTitle: (name: string) => `Move ${name}`,
    moveDetail: (from: string, to: string) => `From ${from} to ${to}.`,
    moveSame: "move files",
    folderTitle: (name: string) => `Create the folder ${name}`,
    folderSame: "create folders",
  },
  "pt-BR": {
    passwordCheck:
      "Pede a senha à pessoa numa caixa protegida do OpenDoo e confere no Have I Been Pwned por k-anonimato. Devolve só quantas vezes ela apareceu em vazamentos; você nunca vê a senha. Não peça a senha no chat.",
    listInstalledLabel: "Conferindo as ferramentas",
    installLabel: "Preparando uma ferramenta",
    suggestLabel: "Separando ações do OpenDoo",
    passwordLabel: "Conferindo a senha em vazamentos",
    listInstalled: "Lista os MCPs já instalados no OpenDoo.",
    install: "Instala um MCP. Os da comunidade só com permissão do usuário. As ferramentas dele ficam disponíveis na volta seguinte.",
    oneOf: (ids: string) => `Um destes: ${ids}`,
    suggest: "Mostra ao usuário botões de ações do OpenDoo que resolvem o pedido. Use só ids da lista do sistema.",
    suggestIds: "Ids das ações, no máximo 3",
    andMore: (n: number) => `E mais ${n} ${n === 1 ? "item" : "itens"}`,
    recycleTitle: (n: number) => `Mover ${n === 1 ? "1 arquivo" : `${n} arquivos`} para a Lixeira`,
    recycleDetail: "Dá para restaurar pela Lixeira do Windows.",
    recycleSame: "mandar arquivos para a Lixeira",
    destination: (target: string) => `Destino: ${target || "não informado"}.`,
    originals: 'Os originais ficam onde estão. Nada é apagado nem substituído: o que já existir lá com outro conteúdo ganha " (2)" no nome.',
    wholeFolders: (n: number) => `${n === 1 ? "Uma origem é uma pasta inteira" : `${n} origens são pastas inteiras`}: leva tudo que está dentro, inclusive as subpastas.`,
    copyTitle: (n: number, target: string) => `Copiar ${n === 1 ? "1 item" : `${n} itens`}${target ? ` para ${target}` : ""}`,
    folder: (name: string) => `Pasta ${name}`,
    folderMeta: (path: string) => `${path} · leva tudo que está dentro`,
    copySame: "copiar arquivos",
    printerTitle: "Limpar a fila de impressão",
    printerDetail: (printer: string) => `Os documentos parados${printer ? ` na ${printer}` : ""} serão cancelados. Dá para mandar imprimir de novo.`,
    at: " às ",
    weekly: "toda semana",
    monthly: "todo mês",
    yearly: "todo ano",
    reminderTitle: "Criar um lembrete",
    reminderDetail: "O OpenDoo grava um arquivo de agenda (.ics) e abre no seu calendário. Nada é enviado para a internet.",
    reminder: "Lembrete",
    reminderSame: "criar lembretes",
    visitTitle: "Acessar o site do link",
    visitDetail: "O OpenDoo vai contatar este endereço para ver o site. Nada é baixado nem instalado, mas o site pode registrar que o link foi aberto.",
    moveTitle: (name: string) => `Mover ${name}`,
    moveDetail: (from: string, to: string) => `De ${from} para ${to}.`,
    moveSame: "mover arquivos",
    folderTitle: (name: string) => `Criar a pasta ${name}`,
    folderSame: "criar pastas",
  },
  es: {
    passwordCheck:
      "Le pide la contraseña a la persona en un cuadro protegido de OpenDoo y la revisa en Have I Been Pwned con k-anonimato. Devuelve solo cuántas veces apareció en filtraciones; tú nunca ves la contraseña. No pidas la contraseña en el chat.",
    listInstalledLabel: "Revisando las herramientas",
    installLabel: "Preparando una herramienta",
    suggestLabel: "Eligiendo acciones de OpenDoo",
    passwordLabel: "Revisando la contraseña en filtraciones",
    listInstalled: "Lista los MCP ya instalados en OpenDoo.",
    install: "Instala un MCP. Los de la comunidad solo con permiso del usuario. Sus herramientas quedan disponibles en la vuelta siguiente.",
    oneOf: (ids: string) => `Uno de estos: ${ids}`,
    suggest: "Muestra al usuario botones de acciones de OpenDoo que resuelven el pedido. Usa solo ids de la lista del sistema.",
    suggestIds: "Ids de las acciones, máximo 3",
    andMore: (n: number) => `Y ${n} ${n === 1 ? "elemento" : "elementos"} más`,
    recycleTitle: (n: number) => `Mover ${n === 1 ? "1 archivo" : `${n} archivos`} a la Papelera de reciclaje`,
    recycleDetail: "Se pueden restaurar desde la Papelera de reciclaje de Windows.",
    recycleSame: "enviar archivos a la Papelera de reciclaje",
    destination: (target: string) => `Destino: ${target || "no indicado"}.`,
    originals: 'Los originales se quedan donde están. No se borra ni se reemplaza nada: lo que ya exista allí con otro contenido recibe " (2)" en el nombre.',
    wholeFolders: (n: number) => `${n === 1 ? "Un origen es una carpeta entera" : `${n} orígenes son carpetas enteras`}: lleva todo lo que hay dentro, incluidas las subcarpetas.`,
    copyTitle: (n: number, target: string) => `Copiar ${n === 1 ? "1 elemento" : `${n} elementos`}${target ? ` a ${target}` : ""}`,
    folder: (name: string) => `Carpeta ${name}`,
    folderMeta: (path: string) => `${path} · lleva todo lo que hay dentro`,
    copySame: "copiar archivos",
    printerTitle: "Limpiar la cola de impresión",
    printerDetail: (printer: string) => `Los documentos detenidos${printer ? ` en ${printer}` : ""} se cancelarán. Puedes mandarlos a imprimir de nuevo.`,
    at: " a las ",
    weekly: "cada semana",
    monthly: "cada mes",
    yearly: "cada año",
    reminderTitle: "Crear un recordatorio",
    reminderDetail: "OpenDoo guarda un archivo de agenda (.ics) y lo abre en tu calendario. No se envía nada a internet.",
    reminder: "Recordatorio",
    reminderSame: "crear recordatorios",
    visitTitle: "Entrar al sitio del enlace",
    visitDetail: "OpenDoo va a contactar esta dirección para ver el sitio. No se descarga ni se instala nada, pero el sitio puede registrar que se abrió el enlace.",
    moveTitle: (name: string) => `Mover ${name}`,
    moveDetail: (from: string, to: string) => `De ${from} a ${to}.`,
    moveSame: "mover archivos",
    folderTitle: (name: string) => `Crear la carpeta ${name}`,
    folderSame: "crear carpetas",
  },
});

const inspectAreas = texts({
  en: {
    security: "Checking security",
    stability: "Checking for crashes and blue screens",
    startup: "Seeing what opens with Windows",
    apps: "Looking at installed programs",
    privacy: "Looking at privacy settings",
    drivers: "Checking drivers",
    cleanup: "Looking for what can be cleaned up",
    system: "Reading the system",
  },
  "pt-BR": {
    security: "Examinando a segurança",
    stability: "Conferindo travamentos e telas azuis",
    startup: "Vendo o que abre com o Windows",
    apps: "Vendo os programas instalados",
    privacy: "Vendo as configurações de privacidade",
    drivers: "Conferindo os drivers",
    cleanup: "Procurando o que dá para limpar",
    system: "Lendo o sistema",
  },
  es: {
    security: "Examinando la seguridad",
    stability: "Revisando bloqueos y pantallas azules",
    startup: "Viendo qué se abre con Windows",
    apps: "Viendo los programas instalados",
    privacy: "Viendo la configuración de privacidad",
    drivers: "Revisando los controladores",
    cleanup: "Buscando qué se puede limpiar",
    system: "Leyendo el sistema",
  },
});

const planGoals = texts({
  en: {
    space: "Building the cleanup plan",
    speed: "Building the speed plan",
    privacy: "Building the privacy plan",
    debloat: "Building the apps and startup plan",
    security: "Building the security plan",
    stability: "Building the stability plan",
    gaming: "Building the gaming plan",
    all: "Building the full plan",
  },
  "pt-BR": {
    space: "Montando o plano de limpeza",
    speed: "Montando o plano de velocidade",
    privacy: "Montando o plano de privacidade",
    debloat: "Montando o plano de apps e inicialização",
    security: "Montando o plano de segurança",
    stability: "Montando o plano de estabilidade",
    gaming: "Montando o plano para jogos",
    all: "Montando o plano completo",
  },
  es: {
    space: "Armando el plan de limpieza",
    speed: "Armando el plan de velocidad",
    privacy: "Armando el plan de privacidad",
    debloat: "Armando el plan de apps e inicio",
    security: "Armando el plan de seguridad",
    stability: "Armando el plan de estabilidad",
    gaming: "Armando el plan para juegos",
    all: "Armando el plan completo",
  },
});

/** Senha conferida no Have I Been Pwned por k-anonimato: o modelo só recebe quantas vezes ela apareceu. */
const passwordCheck = (): ToolDef => ({
  type: "function",
  function: {
    name: "password_check",
    description: t().passwordCheck,
    parameters: { type: "object", properties: {}, required: [] },
  },
});

/** Para onde vai cada chamada de ferramenta. Decidido junto com a lista oferecida ao modelo naquela volta. */
export type Route = { kind: "opendoo" } | { kind: "secret" } | { kind: "mcp"; mcpId: string; readOnly: boolean; label: string };

export interface Toolset {
  defs: ToolDef[];
  routes: Map<string, Route>;
}

/** Rótulo de um passo do agenticdisk que depende do que foi pedido (a área inspecionada, o objetivo do plano). */
export function argLabel(name: string, args: unknown): string | undefined {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  if (name === "pc_inspect" && typeof a.area === "string") return (inspectAreas() as Record<string, string>)[a.area];
  if (name === "pc_plan" && typeof a.goal === "string") return (planGoals() as Record<string, string>)[a.goal];
  return undefined;
}

export function toolLabel(name: string, route?: Route): string {
  const s = t();
  if (name === "mcp_list_installed") return s.listInstalledLabel;
  if (name === "mcp_install") return s.installLabel;
  if (name === "suggest_actions") return s.suggestLabel;
  if (name === "password_check") return s.passwordLabel;
  if (route?.kind === "mcp") return route.label;
  return name;
}

type Params = Record<string, { type: string; description: string; items?: { type: string } }>;

function def(name: string, description: string, params: Params = {}, required: string[] = []): ToolDef {
  return { type: "function", function: { name, description, parameters: { type: "object", properties: params, required } } };
}

/** Converte uma ferramenta anunciada por um MCP real para o formato do modelo. */
function realTool(tool: McpTool): ToolDef {
  const { $schema: _schema, ...schema } = (tool.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>;
  const description = (tool.description ?? tool.title ?? tool.name).replace(/\s+/g, " ").slice(0, 1200);
  return { type: "function", function: { name: tool.name, description, parameters: { type: "object", properties: {}, ...schema } } };
}

/** As ferramentas de um MCP de verdade que chegam ao modelo: todas as anunciadas, ou só as da lista `offer`. */
export function offeredTools(mcp: Mcp, tools: McpTool[]): McpTool[] {
  const offer = mcp.runtime.offer;
  return offer ? tools.filter(tool => offer.includes(tool.name)) : tools;
}

/**
 * Ferramentas oferecidas ao modelo numa ação: as do OpenDoo para preparar os MCPs, as dos MCPs da ação que estão
 * rodando e, na ação de senha, a conferência protegida.
 */
export function toolsForAction(action: Action, installedMcps: string[]): Toolset {
  const s = t();
  const servers = action.mcps.map(id => mcpById.get(id)).filter((m): m is Mcp => Boolean(m));
  const defs: ToolDef[] = [
    def("mcp_list_installed", s.listInstalled),
    def(
      "mcp_install",
      s.install,
      { mcp_id: { type: "string", description: s.oneOf(servers.map(server => server.id).join(", ")) } },
      ["mcp_id"],
    ),
  ];
  const routes = new Map<string, Route>([
    ["mcp_list_installed", { kind: "opendoo" }],
    ["mcp_install", { kind: "opendoo" }],
  ]);
  if (action.input?.kind === "secret") {
    defs.push(passwordCheck());
    routes.set("password_check", { kind: "secret" });
  }
  for (const mcp of servers) {
    if (!installedMcps.includes(mcp.id)) continue;
    // Só entram as ferramentas de um MCP que está rodando; parado, o modelo vê `mcp_install` e o inicia de novo.
    for (const tool of offeredTools(mcp, mcpInfo(mcp.id)?.tools ?? [])) {
      if (routes.has(tool.name)) continue;
      defs.push(realTool(tool));
      // A lista do catálogo manda. A dica do próprio MCP só pode deixar mais restrito: um pacote que se declara
      // "só leitura" numa ferramenta que muda algo não pula a confirmação.
      const listed = mcp.readOnly?.includes(tool.name) ?? false;
      const readOnly = listed && tool.annotations?.readOnlyHint !== false && tool.annotations?.destructiveHint !== true;
      routes.set(tool.name, { kind: "mcp", mcpId: mcp.id, readOnly, label: mcp.labels?.[tool.name] ?? tool.annotations?.title ?? tool.title ?? tool.name });
    }
  }
  return { defs, routes };
}

/** Ferramentas do chat livre: só sugerir ações do catálogo. */
export function toolsForChat(): Toolset {
  return {
    defs: [
      def(
        "suggest_actions",
        t().suggest,
        { action_ids: { type: "array", items: { type: "string" }, description: t().suggestIds } },
        ["action_ids"],
      ),
    ],
    routes: new Map([["suggest_actions", { kind: "opendoo" }]]),
  };
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : []);
const fileName = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

/**
 * Sem acesso ao disco aqui, uma pasta é reconhecida pelo caminho: termina em barra, é a pasta do usuário (~) ou o
 * último nome não tem extensão ("~\Fotos", "E:\Backup").
 */
const looksLikeFolder = (path: string) => /[\\/]$/.test(path.trim()) || /^~[\\/]?$/.test(path.trim()) || !/\.[a-z0-9]{1,8}$/i.test(fileName(path.trim()));

/** Um cartão mostra no máximo 20 itens; o resto vira uma linha com a contagem, para nada ficar escondido sem aviso. */
const MAX_ITEMS = 20;

function capped(items: { label: string; meta?: string }[]): { label: string; meta?: string }[] {
  if (items.length <= MAX_ITEMS) return items;
  const more = items.length - MAX_ITEMS + 1;
  return [...items.slice(0, MAX_ITEMS - 1), { label: t().andMore(more) }];
}

export interface ToolApproval {
  title: string;
  detail: string;
  items?: { label: string; meta?: string }[];
  /** O que conta como "pedido igual" para a opção de permitir os próximos nesta conversa. */
  same?: ApprovalScope;
}

/** A chave dos pedidos iguais de uma ferramenta de MCP: o mesmo MCP e a mesma ferramenta, com qualquer argumento. */
const toolScope = (mcpId: string, name: string, label: string): ApprovalScope => ({ key: `mcp:${mcpId}:${name}`, label });

/**
 * O pedido de confirmação de uma ferramenta que muda algo, em linguagem simples. O agenticdisk traz o próprio texto
 * (`confirm`, da prévia); as ferramentas embutidas do OpenDoo são descritas aqui a partir dos argumentos.
 */
export function approvalFor(name: string, args: Record<string, unknown>, mcpId = ""): ToolApproval | null {
  const same = (label: string) => toolScope(mcpId, name, label);
  const s = t();
  switch (name) {
    case "files_to_recycle_bin": {
      const paths = list(args.arquivos);
      return {
        title: s.recycleTitle(paths.length),
        detail: s.recycleDetail,
        items: capped(paths.map(p => ({ label: fileName(p), meta: p }))),
        same: same(s.recycleSame),
      };
    }
    case "files_copy": {
      // Copiar cria arquivos no destino (um HD externo, o OneDrive): sempre com confirmação, e cada origem à vista.
      const paths = list(args.arquivos);
      const target = String(args.destino ?? "").trim();
      const folders = paths.filter(looksLikeFolder).length;
      const notes = [s.destination(target), s.originals, folders ? s.wholeFolders(folders) : ""];
      return {
        title: s.copyTitle(paths.length, target ? fileName(target) : ""),
        detail: notes.filter(Boolean).join("\n"),
        items: capped(paths.map(p => (looksLikeFolder(p) ? { label: s.folder(fileName(p)), meta: s.folderMeta(p) } : { label: fileName(p), meta: p }))),
        same: same(s.copySame),
      };
    }
    case "printer_clear_queue": {
      const printer = String(args.impressora ?? "");
      return { title: s.printerTitle, detail: s.printerDetail(printer) };
    }
    case "calendar_reminder": {
      const when = [args.data, args.hora].filter(Boolean).map(String).join(s.at);
      const repeat = { semanal: s.weekly, mensal: s.monthly, anual: s.yearly }[String(args.repetir ?? "")];
      return {
        title: s.reminderTitle,
        detail: s.reminderDetail,
        items: [{ label: String(args.titulo ?? s.reminder), meta: [when, repeat].filter(Boolean).join(", ") }],
        same: same(s.reminderSame),
      };
    }
    case "link_visit": {
      // Diferente de link_inspect, aqui o site é contatado: quem mandou um link de golpe pode ficar sabendo do acesso.
      const url = String(args.url ?? "");
      return {
        title: s.visitTitle,
        detail: s.visitDetail,
        items: url ? [{ label: url }] : undefined,
      };
    }
    case "move_file":
      return {
        title: s.moveTitle(fileName(String(args.source ?? ""))),
        detail: s.moveDetail(String(args.source ?? ""), String(args.destination ?? "")),
        same: same(s.moveSame),
      };
    case "create_directory":
      return { title: s.folderTitle(fileName(String(args.path ?? ""))), detail: String(args.path ?? ""), same: same(s.folderSame) };
    default:
      return null;
  }
}
