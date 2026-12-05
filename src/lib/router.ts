import { useSyncExternalStore } from "react";

export type Route =
  | { name: "home" }
  | { name: "marketplace"; tab: "acoes" | "colecoes" | "mcps" }
  | { name: "action"; id: string }
  | { name: "collection"; id: string }
  | { name: "run"; id: string }
  | { name: "library" }
  | { name: "history" }
  | { name: "settings" }
  | { name: "connect" };

/** Um trecho malformado ("%E0") faz `decodeURIComponent` lançar e derrubaria a tela inteira: fica como veio. */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parse(hash: string): Route {
  const [first = "", second = ""] = hash.replace(/^#\/?/, "").split("/").map(decode);
  switch (first) {
    case "marketplace":
      return { name: "marketplace", tab: second === "colecoes" || second === "mcps" ? second : "acoes" };
    case "acao":
      return second ? { name: "action", id: second } : { name: "home" };
    case "colecao":
      return second ? { name: "collection", id: second } : { name: "home" };
    case "execucao":
      return second ? { name: "run", id: second } : { name: "history" };
    case "minhas-acoes":
      return { name: "library" };
    case "historico":
      return { name: "history" };
    case "configuracoes":
      return { name: "settings" };
    case "conectar":
      return { name: "connect" };
    // Os planos do OpenDoo saíram; um link antigo cai nas opções.
    case "planos":
      return { name: "connect" };
    default:
      return { name: "home" };
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case "home":
      return "#/";
    case "marketplace":
      return route.tab === "acoes" ? "#/marketplace" : `#/marketplace/${route.tab}`;
    case "action":
      return `#/acao/${encodeURIComponent(route.id)}`;
    case "collection":
      return `#/colecao/${encodeURIComponent(route.id)}`;
    case "run":
      return `#/execucao/${encodeURIComponent(route.id)}`;
    case "library":
      return "#/minhas-acoes";
    case "history":
      return "#/historico";
    case "settings":
      return "#/configuracoes";
    case "connect":
      return "#/conectar";
  }
}

export function navigate(route: Route) {
  window.location.hash = href(route);
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  return parse(hash);
}
