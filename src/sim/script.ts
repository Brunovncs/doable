import { actions, mcpById } from "@/data/catalog";
import { buildPrompt, installLine } from "@/data/prompt";
import type { ExecMode } from "@/data/connections";
import type { Action, Mcp } from "@/data/types";
import type { RunMessage, SimEvent } from "@/state/types";

let seq = 0;
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

const msg = (delay: number, message: RunMessage): SimEvent => ({ type: "message", delay, message });

function step(label: string, detail: string | undefined, ms: number, delay = 500): SimEvent[] {
  const id = uid("step");
  return [msg(delay, { id, kind: "step", label, detail, status: "running" }), { type: "stepDone", delay: ms, stepId: id }];
}

/**
 * Roteiro completo de uma ação: prompt, instalação dos MCPs que faltam, ferramentas, explicação, aprovação e resultado.
 * Um agente externo instala os MCPs por conta própria. O agente do Doable só instala MCP verificado sem perguntar.
 */
export function actionScript(action: Action, installedMcps: string[], mode: ExecMode): { messages: RunMessage[]; queue: SimEvent[] } {
  const messages: RunMessage[] = [{ id: uid("prompt"), kind: "prompt", text: buildPrompt(action) }];
  const queue: SimEvent[] = [];
  const missing = action.mcps.map(id => mcpById.get(id)).filter((m): m is Mcp => Boolean(m && !installedMcps.includes(m.id)));
  const external = mode === "external";

  if (missing.length) {
    const names = missing.map(m => m.name).join(" e ");
    queue.push(msg(700, { id: uid("agent"), kind: "agent", text: `Para isso preciso do ${names}. ${missing.length === 1 ? "Vou instalar" : "Vou instalar os dois"} agora.` }));
    for (const mcp of missing) {
      const install = [
        ...step(external ? `Instalando o MCP ${mcp.name}` : `Preparando ${mcp.name}${mcp.verified ? " (verificado pelo Doable)" : ""}`, installLine(mcp), 1600),
        { type: "mcpInstalled", delay: 0, mcpId: mcp.id } satisfies SimEvent,
      ];
      if (external || mcp.verified) {
        queue.push(...install);
        continue;
      }
      queue.push({
        type: "approval",
        delay: 600,
        message: {
          id: uid("approval"),
          kind: "approval",
          title: `Instalar ${mcp.name}, um MCP da comunidade?`,
          detail: `O Doable não revisou este código. Ele roda no seu computador com as permissões desta ação (${installLine(mcp)}).`,
          status: "pending",
        },
        onApprove: install,
        onDeny: [msg(400, { id: uid("agent"), kind: "agent", text: `Tudo bem, não instalei o ${mcp.name}. Sem ele esta ação não consegue continuar.` }), { type: "finish", delay: 100 }],
      });
    }
  } else {
    queue.push(msg(700, { id: uid("agent"), kind: "agent", text: "Os MCPs dessa ação já estão instalados. Começando." }));
  }

  const rest: SimEvent[] = [];
  for (const tool of action.sim.tools) rest.push(...step(tool.label, tool.name, 1300));
  for (const visual of action.sim.visuals ?? []) rest.push(msg(450, { id: uid("visual"), kind: "visual", visual }));

  rest.push(msg(600, { id: uid("agent"), kind: "agent", text: action.sim.explanation }));
  const result = msg(500, { id: uid("result"), kind: "result", title: action.sim.result.title, items: action.sim.result.items });

  if (action.sim.approval) {
    const a = action.sim.approval;
    rest.push({
      type: "approval",
      delay: 700,
      message: { id: uid("approval"), kind: "approval", title: a.title, detail: a.detail, items: a.items, status: "pending" },
      onApprove: [...step("Aplicando a mudança", undefined, 1500, 300), msg(400, { id: uid("agent"), kind: "agent", text: a.doneText }), result, { type: "finish", delay: 200 }],
      onDeny: [msg(400, { id: uid("agent"), kind: "agent", text: a.deniedText }), result, { type: "finish", delay: 200 }],
    });
  } else {
    rest.push(result, { type: "finish", delay: 200 });
  }

  const input = action.sim.input;
  if (input) {
    queue.push({
      type: "input",
      delay: 600,
      message: { id: uid("input"), kind: "input", field: input, status: "pending" },
      // A senha é conferida de verdade na tela, e o resto do roteiro vem do resultado (passwordEvents).
      onSubmit: input.kind === "secret" ? [] : rest,
      onCancel: [msg(300, { id: uid("agent"), kind: "agent", text: "Tudo bem, parei por aqui. Quando quiser, é só rodar de novo." }), { type: "finish", delay: 100 }],
    });
  } else {
    queue.push(...rest);
  }
  return { messages, queue };
}

/** O fim da ação de senha vazada, a partir do que a consulta real devolveu. */
export function passwordEvents(count: number): SimEvent[] {
  const found = count > 0;
  const text = found
    ? `Essa senha já apareceu ${count.toLocaleString("pt-BR")} ${count === 1 ? "vez" : "vezes"} em vazamentos. Quem tenta invadir contas testa primeiro as senhas dessas listas, então troque agora em todos os lugares onde você usa ela, por uma senha nova e diferente em cada site. Um gerenciador de senhas ajuda a não precisar decorar.`
    : "Boa notícia: essa senha não aparece em nenhum vazamento conhecido. Isso não garante que ela seja forte. Se for curta ou se você usa a mesma em vários sites, vale trocar mesmo assim.";
  return [
    msg(500, { id: uid("agent"), kind: "agent", text }),
    msg(400, {
      id: uid("result"),
      kind: "result",
      title: "Resultado",
      items: found
        ? [
            { label: "Vezes em vazamentos", value: count.toLocaleString("pt-BR"), tone: "danger" },
            { label: "O que fazer", value: "Trocar agora", tone: "danger" },
          ]
        : [
            { label: "Vezes em vazamentos", value: "0", tone: "success" },
            { label: "O que fazer", value: "Nada urgente", tone: "success" },
          ],
    }),
    { type: "finish", delay: 200 },
  ];
}

const normalize = (text: string) => text.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");

const stopwords = new Set(
  "minha minhas meu meus nao para com que uma umas uns isso essa esse esta este estou esta tem ter tava fica ficou nada tudo muito mais como quando onde porque pra pro dos das nos nas pelo pela sobre ajuda preciso quero voce".split(" "),
);

/** Ações cujo nome, resumo ou etiquetas aparecem no texto livre do usuário. Só as de melhor pontuação. */
export function matchActions(text: string, limit = 3): Action[] {
  const words = normalize(text)
    .split(/[^a-z0-9]+/)
    .filter(w => w.length > 2 && !stopwords.has(w));
  if (!words.length) return [];
  const scored = actions
    .map(action => {
      const haystack = normalize([action.name, action.summary, ...action.tags].join(" "));
      const score = words.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0);
      return { action, score };
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.action.installs - a.action.installs);
  const top = scored[0]?.score ?? 0;
  return scored
    .filter(entry => entry.score === top)
    .slice(0, limit)
    .map(entry => entry.action);
}

/** Resposta simulada a uma mensagem livre no campo de chat. */
export function chatReply(text: string): SimEvent[] {
  const found = matchActions(text);
  const events: SimEvent[] = [...step("Entendendo o pedido", undefined, 1100, 300)];
  if (found.length) {
    events.push(
      msg(400, { id: uid("agent"), kind: "agent", text: found.length === 1 ? "Tenho uma ação pronta para isso:" : "Encontrei ações que resolvem isso. Qual delas?" }),
      msg(250, { id: uid("sugg"), kind: "suggestions", actionIds: found.map(a => a.id) }),
    );
  } else {
    events.push(
      msg(400, {
        id: uid("agent"),
        kind: "agent",
        text: "Ainda não tenho uma ação pronta para isso. Posso procurar um MCP que resolva no marketplace, ou você pode descrever com outras palavras.",
      }),
    );
  }
  events.push({ type: "finish", delay: 100 });
  return events;
}

/** Resposta a uma mensagem de acompanhamento dentro de uma execução. */
export function followUpReply(text: string): SimEvent[] {
  const found = matchActions(text, 2);
  const events: SimEvent[] = [...step("Pensando", undefined, 900, 300)];
  events.push(
    msg(400, {
      id: uid("agent"),
      kind: "agent",
      text: found.length
        ? "Posso fazer isso com outra ação:"
        : "Anotado. Nesta versão de demonstração eu só simulo as respostas, mas um agente de verdade continuaria a partir daqui com os mesmos MCPs.",
    }),
  );
  if (found.length) events.push(msg(250, { id: uid("sugg"), kind: "suggestions", actionIds: found.map(a => a.id) }));
  events.push({ type: "finish", delay: 100 });
  return events;
}
