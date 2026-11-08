import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalRuntimeId } from "@/data/connections";
import { desktop, errorText, hardware, probe, type Hardware, type Probe } from "./bridge";

export type ProbeState = { status: "loading" } | { status: "ok"; probe: Probe } | { status: "error"; error: string };

const loading: ProbeState = { status: "loading" };

/**
 * Procura o programa de IA local e lista os modelos. Cada resultado fica guardado com o endereço que o pediu, e
 * `refresh` sempre consulta o endereço atual (mesmo chamado por um callback antigo), então uma busca atrasada de
 * um endereço anterior nunca aparece como se fosse do atual.
 */
export function useLocalProbe(runtime: LocalRuntimeId, baseUrl: string) {
  const key = `${runtime}|${baseUrl}`;
  const [entry, setEntry] = useState<{ key: string; state: ProbeState }>({ key: "", state: loading });
  const target = useRef({ runtime, baseUrl, key });
  const latest = useRef<Record<string, number>>({});

  useEffect(() => {
    target.current = { runtime, baseUrl, key };
  }, [runtime, baseUrl, key]);

  const refresh = useCallback(async (): Promise<Probe | null> => {
    if (!desktop) return null;
    const { runtime: r, baseUrl: url, key: k } = target.current;
    const mine = (latest.current[k] ?? 0) + 1;
    latest.current[k] = mine;
    // Mantém a lista na tela enquanto atualiza; só volta a "procurando" se ainda não havia nada deste endereço.
    setEntry(e => (e.key === k && e.state.status === "ok" ? e : { key: k, state: loading }));
    const current = () => latest.current[k] === mine && target.current.key === k;
    try {
      const found = await probe(r, url);
      if (current()) setEntry({ key: k, state: { status: "ok", probe: found } });
      return found;
    } catch (error) {
      if (current()) setEntry({ key: k, state: { status: "error", error: errorText(error) } });
      return null;
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [key, refresh]);

  return { state: entry.key === key ? entry.state : loading, refresh };
}

export function useHardware() {
  const [info, setInfo] = useState<Hardware | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    hardware()
      .then(h => alive && setInfo(h))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return info;
}
