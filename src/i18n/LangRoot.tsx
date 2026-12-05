import { Fragment, type ReactNode } from "react";
import { useLang } from "./index";

/**
 * Monta a árvore de novo quando o idioma muda: os textos são lidos na renderização, e as telas guardadas em estado
 * local (um passo de configuração aberto) também voltam no idioma novo. O estado do app fica fora, no StoreProvider.
 */
export function LangRoot({ children }: { children: ReactNode }) {
  const lang = useLang();
  return <Fragment key={lang}>{children}</Fragment>;
}
