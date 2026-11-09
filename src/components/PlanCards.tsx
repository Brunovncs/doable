import { useState } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { BillingPrice, BillingToggle } from "@/components/arc/billing-toggle/billing-toggle";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { plans, type Plan } from "@/data/connections";
import { useDelay } from "@/lib/useFakeAsync";
import { useStore } from "@/state/context";
import styles from "./PlanCards.module.css";

/** O checkout simulado: fechado, conferindo o plano escolhido ou pagando. */
type Checkout = { status: "closed" } | { status: "review"; plan: Plan } | { status: "paying"; plan: Plan };

const billingOptions = [
  { value: "monthly", label: "Mensal" },
  { value: "yearly", label: "Anual", badge: "Economize 20%" },
];

/** Planos do Agente do Doable, com checkout simulado. */
export function PlanCards({ onSubscribed }: { onSubscribed?: () => void }) {
  const { state, dispatch } = useStore();
  const [billing, setBilling] = useState<"monthly" | "yearly">(state.connection.billing);
  const [checkout, setCheckout] = useState<Checkout>({ status: "closed" });
  const payment = useDelay();
  const yearly = billing === "yearly";
  const current = state.connection.mode === "doable" ? state.connection.plan : null;
  const paying = checkout.status === "paying";

  function choose(plan: Plan) {
    if (plan.monthly === 0) {
      dispatch({ type: "activateMode", mode: "doable", connection: { plan: plan.id } });
      onSubscribed?.();
    } else {
      setCheckout({ status: "review", plan });
    }
  }

  function pay(plan: Plan) {
    setCheckout({ status: "paying", plan });
    payment.start(() => {
      dispatch({ type: "activateMode", mode: "doable", connection: { plan: plan.id, billing } });
      setCheckout({ status: "closed" });
      onSubscribed?.();
    });
  }

  // Durante o pagamento a caixa não fecha: não há como desistir de uma cobrança no meio.
  const close = () => !paying && setCheckout({ status: "closed" });

  const price = (plan: Plan) => (yearly ? plan.yearly : plan.monthly);

  return (
    <div className={styles.wrap}>
      <BillingToggle label="Cobrança" options={billingOptions} value={billing} onValueChange={v => setBilling(v as "monthly" | "yearly")} />
      <ul className={styles.plans}>
        {plans.map(plan => {
          const isCurrent = current === plan.id;
          return (
            <li key={plan.id} className={styles.plan} data-recommended={plan.recommended || undefined}>
              <div className={styles.head}>
                <h4 className={styles.name}>{plan.name}</h4>
                {isCurrent ? (
                  <Badge tone="success" size="sm" dot>
                    Seu plano
                  </Badge>
                ) : (
                  plan.recommended && (
                    <Badge tone="info" size="sm">
                      Recomendado
                    </Badge>
                  )
                )}
              </div>
              <BillingPrice
                currency="R$ "
                amount={price(plan)}
                was={yearly && plan.monthly > plan.yearly ? plan.monthly : undefined}
                period={plan.monthly === 0 ? "para sempre" : yearly ? "por mês, cobrado por ano" : "por mês"}
              />
              <p className={styles.blurb}>{plan.blurb}</p>
              <ul className={styles.points}>
                {plan.points.map(point => (
                  <li key={point}>
                    <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                    {point}
                  </li>
                ))}
              </ul>
              <Button
                className={styles.cta}
                variant={plan.recommended && !isCurrent ? "primary" : "secondary"}
                disabled={isCurrent}
                onClick={() => choose(plan)}
              >
                {isCurrent ? "Plano atual" : plan.monthly === 0 ? (current ? "Mudar para o Grátis" : "Começar grátis") : `Assinar ${plan.name}`}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>Preços de demonstração. Uma execução é um clique num botão ou uma pergunta ao agente.</p>

      <Dialog open={checkout.status !== "closed"} onOpenChange={open => !open && close()}>
        {checkout.status !== "closed" && (
          <DialogContent title={`Assinar o plano ${checkout.plan.name}`} description="Pagamento simulado: nenhum valor é cobrado.">
            <div className={styles.checkout}>
              <div className={styles.summary}>
                <span>
                  {checkout.plan.name}, {yearly ? "anual" : "mensal"}
                </span>
                <span className={styles.total}>
                  R$ {yearly ? checkout.plan.yearly * 12 : checkout.plan.monthly}
                  {yearly ? " por ano" : " por mês"}
                </span>
              </div>
              <p className={styles.note}>{checkout.plan.runs.toLocaleString("pt-BR")} execuções por mês. Cancele quando quiser.</p>
              <div className={styles.actions}>
                <Button loading={paying} onClick={() => !paying && pay(checkout.plan)}>
                  Assinar
                </Button>
                <Button variant="secondary" disabled={paying} onClick={close}>
                  Cancelar
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
