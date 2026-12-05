import { ConfirmMorph, type ConfirmMorphProps } from "@/components/arc/confirm-morph/confirm-morph";

/** ConfirmMorph com os textos de apoio em português: os padrões do Arc são em inglês. */
export function ConfirmButton(props: ConfirmMorphProps) {
  return <ConfirmMorph cancelLabel="Cancelar" pendingLabel="Um momento" errorLabel="Não deu certo" retryLabel="Tentar de novo" undoLabel="Desfazer" undoingLabel="Desfazendo" {...props} />;
}
