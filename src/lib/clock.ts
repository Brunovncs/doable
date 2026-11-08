import { useSyncExternalStore } from "react";

/** Relógio compartilhado que avança a cada 30 s, para tempos relativos e a saudação. */
let snapshot = { now: Date.now(), hour: new Date().getHours() };
const listeners = new Set<() => void>();
let timer: number | undefined;

function tick() {
  const date = new Date();
  snapshot = { now: date.getTime(), hour: date.getHours() };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === undefined) {
    tick();
    timer = window.setInterval(tick, 30_000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

export function useClock() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
