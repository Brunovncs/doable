import { actionById, mcpById } from "@/data/catalog";
import type { Action, Mcp } from "@/data/types";
import type { McpTool, ToolDef } from "./bridge";
import { mcpInfo } from "./mcps";

/**
 * O que cada ferramenta faz no Doable de hoje:
 * - `native`: lida de verdade neste computador pelo Rust, só leitura;
 * - `sim`: o MCP ainda não existe, então devolve dados de demonstração marcados como tal;
 * - `write`: mudaria algo no computador ou fora dele. Sempre pede confirmação e, nesta versão, não aplica nada.
 * - `secret`: pede uma senha numa caixa do Doable e devolve ao modelo só o resultado, nunca a senha.
 */
type Kind = "native" | "sim" | "write" | "secret";

interface Spec {
  label: string;
  description: string;
  kind: Kind;
  params?: Record<string, { type: string; description: string; items?: { type: string } }>;
  required?: string[];
}

const text = (description: string) => ({ type: "string", description });

const specs: Record<string, Spec> = {
  pc_overview: { label: "Lendo processador, memória, discos e programas abertos", kind: "native", description: "Sistema, processador, memória em uso, discos com espaço livre e os programas que mais usam memória." },
  pc_startup: { label: "Listando programas que abrem com o Windows", kind: "native", description: "Programas configurados para abrir junto com o Windows, com indicação de ativo ou desativado." },
  pc_stability: { label: "Conferindo travamentos e telas azuis", kind: "native", description: "Telas azuis, desligamentos inesperados (90 dias) e programas que mais fecharam com erro (30 dias)." },
  pc_apply: {
    label: "Aplicando uma mudança no Windows",
    kind: "write",
    description: "Aplica uma mudança no Windows, como desativar um programa na inicialização. Sempre pede confirmação ao usuário.",
    params: { mudanca: text("O que será mudado, em português simples"), itens: { type: "array", items: { type: "string" }, description: "Itens afetados" } },
    required: ["mudanca"],
  },
  net_adapters: { label: "Conferindo os adaptadores de rede", kind: "native", description: "Adaptadores de rede em uso, endereços e tráfego desde que o PC ligou." },
  net_ping: { label: "Testando a conexão com a internet", kind: "native", description: "Tempo para conectar a Cloudflare, Google e Quad9 (4 tentativas cada) e falhas." },
  net_dns: { label: "Medindo a resolução de nomes (DNS)", kind: "native", description: "Tempo para descobrir o endereço de sites conhecidos." },
  net_speedtest: { label: "Medindo a velocidade", kind: "sim", description: "Velocidade de download e upload." },
  files_scan: { label: "Medindo as pastas do usuário", kind: "native", description: "Tamanho de Downloads, Desktop, Documentos, Imagens, Vídeos, Música e temporários, maiores arquivos e instaladores antigos." },
  files_duplicates: { label: "Procurando arquivos duplicados", kind: "sim", description: "Grupos de arquivos idênticos e o espaço que ocupam." },
  files_to_recycle_bin: {
    label: "Movendo arquivos para a Lixeira",
    kind: "write",
    description: "Move arquivos para a Lixeira (nunca apaga de vez). Sempre pede confirmação ao usuário.",
    params: { arquivos: { type: "array", items: { type: "string" }, description: "Caminhos dos arquivos" }, motivo: text("Por que é seguro remover") },
    required: ["arquivos"],
  },
  doc_read: { label: "Lendo o documento", kind: "sim", description: "Lê o texto de um PDF, documento do Word ou imagem.", params: { arquivo: text("Nome ou caminho do arquivo") } },
  doc_classify: { label: "Entendendo o que é cada documento", kind: "sim", description: "Classifica documentos (contas, contratos, recibos, pessoais)." },
  sheet_open: { label: "Abrindo a planilha", kind: "sim", description: "Abre uma planilha Excel ou CSV.", params: { arquivo: text("Nome ou caminho da planilha") } },
  sheet_profile: { label: "Entendendo as colunas", kind: "sim", description: "Resumo das colunas, totais e tendências da planilha aberta." },
  sheet_query: { label: "Consultando a planilha", kind: "sim", description: "Responde uma pergunta sobre a planilha aberta.", params: { pergunta: text("Pergunta sobre os dados") } },
  scam_signals: { label: "Procurando sinais de golpe", kind: "sim", description: "Procura sinais de golpe numa mensagem: urgência, PIX, links falsos, remetente trocado.", params: { mensagem: text("Texto da mensagem") } },
  link_reputation: { label: "Conferindo o link sem abrir", kind: "sim", description: "Reputação e idade de um domínio, sem abrir o link.", params: { url: text("Endereço do link") } },
  price_search: { label: "Pesquisando preços", kind: "sim", description: "Pesquisa o preço de um produto em lojas brasileiras.", params: { produto: text("Produto procurado") } },
  price_history: { label: "Conferindo o histórico de preço", kind: "sim", description: "Histórico de preço de um produto.", params: { produto: text("Produto") } },
  statement_parse: { label: "Lendo o extrato", kind: "sim", description: "Lê um extrato ou fatura em PDF ou OFX." },
  statement_categorize: { label: "Categorizando gastos", kind: "sim", description: "Categoriza os gastos do extrato lido." },
  travel_requirements: { label: "Consultando exigências de viagem", kind: "sim", description: "Documentos, vistos e vacinas exigidos por destino.", params: { destino: text("País de destino") } },
  printer_list: { label: "Procurando impressoras", kind: "sim", description: "Impressoras instaladas e se estão conectadas." },
  printer_queue: { label: "Lendo a fila de impressão", kind: "sim", description: "Documentos parados na fila de impressão." },
  printer_reset_queue: { label: "Limpando a fila de impressão", kind: "write", description: "Cancela os documentos presos na fila. Pede confirmação.", params: { impressora: text("Nome da impressora") } },
  password_check: {
    label: "Conferindo a senha em vazamentos",
    kind: "secret",
    description:
      "Pede a senha à pessoa numa caixa protegida do Doable e confere no Have I Been Pwned por k-anonimato. Devolve só quantas vezes ela apareceu em vazamentos; você nunca vê a senha. Não peça a senha no chat.",
  },
  breach_lookup: { label: "Consultando vazamentos conhecidos", kind: "sim", description: "Se um e-mail aparece em vazamentos conhecidos.", params: { email: text("E-mail") } },
  drive_list: { label: "Conferindo o que já está na nuvem", kind: "sim", description: "Arquivos já enviados ao armazenamento em nuvem." },
  drive_upload: { label: "Enviando para a nuvem", kind: "write", description: "Envia arquivos para a nuvem. Pede confirmação.", params: { arquivos: { type: "array", items: { type: "string" }, description: "Arquivos" } }, required: ["arquivos"] },
  calendar_list: { label: "Lendo a agenda", kind: "sim", description: "Próximos eventos e lembretes." },
  calendar_create: {
    label: "Criando lembrete na agenda",
    kind: "write",
    description: "Cria um lembrete ou evento. Pede confirmação.",
    params: { titulo: text("Título"), data: text("Data e hora, ex. 2026-11-20 09:00") },
    required: ["titulo", "data"],
  },
};

/** Para onde vai cada chamada de ferramenta. Decidido junto com a lista oferecida ao modelo naquela volta. */
export type Route =
  | { kind: "doable" }
  | { kind: "native" }
  | { kind: "sim" }
  | { kind: "write" }
  | { kind: "secret" }
  | { kind: "mcp"; mcpId: string; readOnly: boolean; label: string };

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
  if (name === "mcp_list_installed") return "Conferindo os MCPs instalados";
  if (name === "mcp_install") return "Instalando MCP";
  if (name === "suggest_actions") return "Separando ações do Doable";
  if (route?.kind === "mcp") return route.label;
  return specs[name]?.label ?? name;
}

function def(name: string, description: string, params: Spec["params"] = {}, required: string[] = []): ToolDef {
  return { type: "function", function: { name, description, parameters: { type: "object", properties: params, required } } };
}

function simTool(mcp: Mcp, name: string): ToolDef {
  const spec = specs[name];
  const description = spec ? `${spec.description} (MCP ${mcp.name})` : `Ferramenta do MCP ${mcp.name}: ${mcp.description}`;
  return def(name, description, spec?.params ?? { detalhe: text("O que verificar, se precisar") }, spec?.required);
}

/** Converte uma ferramenta anunciada por um MCP real para o formato do modelo. */
function realTool(tool: McpTool): ToolDef {
  const { $schema: _schema, ...schema } = (tool.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>;
  const description = (tool.description ?? tool.title ?? tool.name).replace(/\s+/g, " ").slice(0, 1200);
  return { type: "function", function: { name: tool.name, description, parameters: { type: "object", properties: {}, ...schema } } };
}

/** As ferramentas de um MCP de verdade que chegam ao modelo: todas as anunciadas, ou só as da lista `offer`. */
export function offeredTools(mcp: Mcp, tools: McpTool[]): McpTool[] {
  const offer = mcp.runtime?.offer;
  return offer ? tools.filter(tool => offer.includes(tool.name)) : tools;
}

/** Ferramentas oferecidas ao modelo numa ação: as do Doable para MCPs e as dos MCPs da ação que já estão instalados. */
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
  for (const mcp of servers) {
    if (!installedMcps.includes(mcp.id)) continue;
    if (mcp.runtime) {
      // Só entram as ferramentas de um MCP que está rodando; parado, o modelo vê `mcp_install` e o inicia de novo.
      for (const tool of offeredTools(mcp, mcpInfo(mcp.id)?.tools ?? [])) {
        if (routes.has(tool.name)) continue;
        defs.push(realTool(tool));
        const readOnly = tool.annotations?.readOnlyHint ?? mcp.readOnly?.includes(tool.name) ?? false;
        routes.set(tool.name, { kind: "mcp", mcpId: mcp.id, readOnly, label: mcp.labels?.[tool.name] ?? tool.annotations?.title ?? tool.title ?? tool.name });
      }
      continue;
    }
    for (const name of mcp.tools) {
      if (routes.has(name)) continue;
      defs.push(simTool(mcp, name));
      routes.set(name, { kind: specs[name]?.kind ?? "sim" });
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

/** Resultado de demonstração para uma ferramenta que ainda não existe de verdade. */
export function simulatedResult(name: string, actionId: string | null): unknown {
  const action = actionId ? actionById.get(actionId) : undefined;
  const data = action?.sim.result.items.reduce<Record<string, string>>((acc, item) => ({ ...acc, [item.label]: item.value }), {});
  return {
    simulado: true,
    aviso: "Este MCP ainda é simulado no Doable. Diga ao usuário que estes números são de demonstração.",
    ferramenta: name,
    dados: data ?? { observacao: "Sem dados de demonstração para esta ferramenta." },
  };
}

/** Texto do pedido de confirmação para uma ferramenta que mudaria algo. */
export function approvalText(name: string, args: Record<string, unknown>): { title: string; detail: string } {
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String).join(", ") : "");
  switch (name) {
    case "pc_apply":
      return { title: String(args.mudanca ?? "Aplicar uma mudança no Windows"), detail: list(args.itens) || "O agente quer mudar uma configuração do Windows." };
    case "files_to_recycle_bin":
      return { title: `Mover ${Array.isArray(args.arquivos) ? args.arquivos.length : ""} arquivos para a Lixeira`.replace("  ", " "), detail: [list(args.arquivos), args.motivo].filter(Boolean).join(". ") };
    case "printer_reset_queue":
      return { title: "Limpar a fila de impressão", detail: `Os documentos presos ${args.impressora ? `na ${String(args.impressora)} ` : ""}serão cancelados.` };
    case "drive_upload":
      return { title: "Enviar arquivos para a nuvem", detail: list(args.arquivos) };
    case "calendar_create":
      return { title: `Criar lembrete: ${String(args.titulo ?? "")}`, detail: String(args.data ?? "") };
    default:
      return { title: toolLabel(name), detail: JSON.stringify(args) };
  }
}
