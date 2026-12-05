import { mcpById } from "@/data/catalog";
import type { Action, Mcp } from "@/data/types";
import type { ApprovalScope } from "@/state/types";
import type { McpTool, ToolDef } from "./bridge";
import { mcpInfo } from "./mcps";

/** Senha conferida no Have I Been Pwned por k-anonimato: o modelo só recebe quantas vezes ela apareceu. */
const passwordCheck: ToolDef = {
  type: "function",
  function: {
    name: "password_check",
    description:
      "Pede a senha à pessoa numa caixa protegida do Doable e confere no Have I Been Pwned por k-anonimato. Devolve só quantas vezes ela apareceu em vazamentos; você nunca vê a senha. Não peça a senha no chat.",
    parameters: { type: "object", properties: {}, required: [] },
  },
};

/** Para onde vai cada chamada de ferramenta. Decidido junto com a lista oferecida ao modelo naquela volta. */
export type Route = { kind: "doable" } | { kind: "secret" } | { kind: "mcp"; mcpId: string; readOnly: boolean; label: string };

export interface Toolset {
  defs: ToolDef[];
  routes: Map<string, Route>;
}

const inspectAreas: Record<string, string> = {
  security: "Examinando a segurança",
  stability: "Conferindo travamentos e telas azuis",
  startup: "Vendo o que abre com o Windows",
  apps: "Vendo os programas instalados",
  privacy: "Vendo as configurações de privacidade",
  drivers: "Conferindo os drivers",
  cleanup: "Procurando o que dá para limpar",
  system: "Lendo o sistema",
};
const planGoals: Record<string, string> = {
  space: "Montando o plano de limpeza",
  speed: "Montando o plano de velocidade",
  privacy: "Montando o plano de privacidade",
  debloat: "Montando o plano de apps e inicialização",
  security: "Montando o plano de segurança",
  stability: "Montando o plano de estabilidade",
  gaming: "Montando o plano para jogos",
  all: "Montando o plano completo",
};

/** Rótulo de um passo do agenticdisk que depende do que foi pedido (a área inspecionada, o objetivo do plano). */
export function argLabel(name: string, args: unknown): string | undefined {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  if (name === "pc_inspect" && typeof a.area === "string") return inspectAreas[a.area];
  if (name === "pc_plan" && typeof a.goal === "string") return planGoals[a.goal];
  return undefined;
}

export function toolLabel(name: string, route?: Route): string {
  if (name === "mcp_list_installed") return "Conferindo as ferramentas";
  if (name === "mcp_install") return "Preparando uma ferramenta";
  if (name === "suggest_actions") return "Separando ações do Doable";
  if (name === "password_check") return "Conferindo a senha em vazamentos";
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
 * Ferramentas oferecidas ao modelo numa ação: as do Doable para preparar os MCPs, as dos MCPs da ação que estão
 * rodando e, na ação de senha, a conferência protegida.
 */
export function toolsForAction(action: Action, installedMcps: string[]): Toolset {
  const servers = action.mcps.map(id => mcpById.get(id)).filter((m): m is Mcp => Boolean(m));
  const defs: ToolDef[] = [
    def("mcp_list_installed", "Lista os MCPs já instalados no Doable."),
    def(
      "mcp_install",
      "Instala um MCP. Os da comunidade só com permissão do usuário. As ferramentas dele ficam disponíveis na volta seguinte.",
      { mcp_id: { type: "string", description: `Um destes: ${servers.map(s => s.id).join(", ")}` } },
      ["mcp_id"],
    ),
  ];
  const routes = new Map<string, Route>([
    ["mcp_list_installed", { kind: "doable" }],
    ["mcp_install", { kind: "doable" }],
  ]);
  if (action.input?.kind === "secret") {
    defs.push(passwordCheck);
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
        "Mostra ao usuário botões de ações do Doable que resolvem o pedido. Use só ids da lista do sistema.",
        { action_ids: { type: "array", items: { type: "string" }, description: "Ids das ações, no máximo 3" } },
        ["action_ids"],
      ),
    ],
    routes: new Map([["suggest_actions", { kind: "doable" }]]),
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
  return [...items.slice(0, MAX_ITEMS - 1), { label: `E mais ${more} ${more === 1 ? "item" : "itens"}` }];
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
 * (`confirm`, da prévia); as ferramentas embutidas do Doable são descritas aqui a partir dos argumentos.
 */
export function approvalFor(name: string, args: Record<string, unknown>, mcpId = ""): ToolApproval | null {
  const same = (label: string) => toolScope(mcpId, name, label);
  switch (name) {
    case "files_to_recycle_bin": {
      const paths = list(args.arquivos);
      return {
        title: `Mover ${paths.length === 1 ? "1 arquivo" : `${paths.length} arquivos`} para a Lixeira`,
        detail: "Dá para restaurar pela Lixeira do Windows.",
        items: capped(paths.map(p => ({ label: fileName(p), meta: p }))),
        same: same("mandar arquivos para a Lixeira"),
      };
    }
    case "files_copy": {
      // Copiar cria arquivos no destino (um HD externo, o OneDrive): sempre com confirmação, e cada origem à vista.
      const paths = list(args.arquivos);
      const target = String(args.destino ?? "").trim();
      const folders = paths.filter(looksLikeFolder).length;
      const notes = [
        `Destino: ${target || "não informado"}.`,
        "Os originais ficam onde estão. Nada é apagado nem substituído: o que já existir lá com outro conteúdo ganha \" (2)\" no nome.",
        folders ? `${folders === 1 ? "Uma origem é uma pasta inteira" : `${folders} origens são pastas inteiras`}: leva tudo que está dentro, inclusive as subpastas.` : "",
      ];
      return {
        title: `Copiar ${paths.length === 1 ? "1 item" : `${paths.length} itens`}${target ? ` para ${fileName(target)}` : ""}`,
        detail: notes.filter(Boolean).join("\n"),
        items: capped(paths.map(p => (looksLikeFolder(p) ? { label: `Pasta ${fileName(p)}`, meta: `${p} · leva tudo que está dentro` } : { label: fileName(p), meta: p }))),
        same: same("copiar arquivos"),
      };
    }
    case "printer_clear_queue": {
      const printer = String(args.impressora ?? "");
      return { title: "Limpar a fila de impressão", detail: `Os documentos parados${printer ? ` na ${printer}` : ""} serão cancelados. Dá para mandar imprimir de novo.` };
    }
    case "calendar_reminder": {
      const when = [args.data, args.hora].filter(Boolean).map(String).join(" às ");
      const repeat = { semanal: "toda semana", mensal: "todo mês", anual: "todo ano" }[String(args.repetir ?? "")];
      return {
        title: "Criar um lembrete",
        detail: "O Doable grava um arquivo de agenda (.ics) e abre no seu calendário. Nada é enviado para a internet.",
        items: [{ label: String(args.titulo ?? "Lembrete"), meta: [when, repeat].filter(Boolean).join(", ") }],
        same: same("criar lembretes"),
      };
    }
    case "link_visit": {
      // Diferente de link_inspect, aqui o site é contatado: quem mandou um link de golpe pode ficar sabendo do acesso.
      const url = String(args.url ?? "");
      return {
        title: "Acessar o site do link",
        detail: "O Doable vai contatar este endereço para ver o site. Nada é baixado nem instalado, mas o site pode registrar que o link foi aberto.",
        items: url ? [{ label: url }] : undefined,
      };
    }
    case "move_file":
      return {
        title: `Mover ${fileName(String(args.source ?? ""))}`,
        detail: `De ${String(args.source ?? "")} para ${String(args.destination ?? "")}.`,
        same: same("mover arquivos"),
      };
    case "create_directory":
      return { title: `Criar a pasta ${fileName(String(args.path ?? ""))}`, detail: String(args.path ?? ""), same: same("criar pastas") };
    default:
      return null;
  }
}
