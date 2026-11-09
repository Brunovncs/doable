import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Um atraso que pode ser cancelado, sem estado próprio: `start(fn)` chama `fn` depois de `ms`, `cancel()` desiste.
 * Para telas que guardam a etapa do fluxo num estado só (ver `useFakeAsync` para o caso de um botão simples).
 */
export function useDelay(ms = 1200) {
  const timer = useRef<number | undefined>(undefined);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const start = useCallback(
    (fn: () => void) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = undefined;
        fn();
      }, ms);
    },
    [ms],
  );

  useEffect(() => cancel, [cancel]);

  return { start, cancel };
}

/**
 * Simula uma operação demorada (login, detecção, pagamento): `run(fn)` espera `ms` e chama `fn`.
 * `cancel()` desiste da operação em andamento, para um "Cancelar" ou uma troca de opção não aplicar o resultado antigo.
 */
export function useFakeAsync(ms = 1200) {
  const [pending, setPending] = useState(false);
  const delay = useDelay(ms);

  const cancel = () => {
    delay.cancel();
    setPending(false);
  };

  const run = (fn: () => void) => {
    setPending(true);
    delay.start(() => {
      setPending(false);
      fn();
    });
  };
  return { pending, run, cancel };
}
