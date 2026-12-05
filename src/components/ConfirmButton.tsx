import { ConfirmMorph, type ConfirmMorphProps } from "@/components/arc/confirm-morph/confirm-morph";
import { texts } from "@/i18n";

const t = texts({
  en: { cancel: "Cancel", pending: "One moment", error: "That didn't work", retry: "Try again", undo: "Undo", undoing: "Undoing" },
  "pt-BR": { cancel: "Cancelar", pending: "Um momento", error: "Não deu certo", retry: "Tentar de novo", undo: "Desfazer", undoing: "Desfazendo" },
  es: { cancel: "Cancelar", pending: "Un momento", error: "No funcionó", retry: "Intentar de nuevo", undo: "Deshacer", undoing: "Deshaciendo" },
});

/** ConfirmMorph com os textos de apoio no idioma do app: os padrões do Arc são fixos em inglês. */
export function ConfirmButton(props: ConfirmMorphProps) {
  const s = t();
  return <ConfirmMorph cancelLabel={s.cancel} pendingLabel={s.pending} errorLabel={s.error} retryLabel={s.retry} undoLabel={s.undo} undoingLabel={s.undoing} {...props} />;
}
