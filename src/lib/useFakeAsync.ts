import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Simula uma operação demorada (login, detecção, pagamento): `run(fn)` espera `ms` e chama `fn`.
 * `cancel()` desiste da operação em andamento, para um "Cancelar" ou uma troca de opção não aplicar o resultado antigo.
 */
export function useFakeAsync(ms = 1200) {
  const [pending, setPending] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setPending(false);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = (fn: () => void) => {
    window.clearTimeout(timer.current);
    setPending(true);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setPending(false);
      fn();
    }, ms);
  };
  return { pending, run, cancel };
}
