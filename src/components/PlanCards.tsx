import { useState } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { BillingPrice, BillingToggle } from "@/components/arc/billing-toggle/billing-toggle";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { plans, type Plan } from "@/data/connections";
import { useFakeAsync } from "@/lib/useFakeAsync";
import { useStore } from "@/state/context";
import styles from "./PlanCards.module.css";

const billingOptions = [
  { value: "monthly", label: "Mensal" },
  { value: "yearly", label: "Anual", badge: "Economize 20%" },
];

/** Planos do Agente do Doable, com checkout simulado. */
export function PlanCards({ onSubscribed }: { onSubscribed?: () => void }) {
  const { state, dispatch } = useStore();
  const [billing, setBilling] = useState<"monthly" | "yearly">(state.connection.billing);
  const [checkout, setCheckout] = useState<Plan | null>(null);
  const pay = useFakeAsync();
  const yearly = billing === "yearly";
  const current = state.connection.mode === "doable" ? state.connection.plan : null;

  function choose(plan: Plan) {
    if (plan.monthly === 0) {
      dispatch({ type: "updateConnection", connection: { plan: plan.id, mode: "doable" } });
      onSubscribed?.();
    } else {
      setCheckout(plan);
    }
  }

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

      <Dialog open={checkout !== null} onOpenChange={open => !open && !pay.pending && setCheckout(null)}>
        {checkout && (
          <DialogContent title={`Assinar o plano ${checkout.name}`} description="Pagamento simulado: nenhum valor é cobrado.">
            <div className={styles.checkout}>
              <div className={styles.summary}>
                <span>
                  {checkout.name}, {yearly ? "anual" : "mensal"}
                </span>
                <span className={styles.total}>
                  R$ {yearly ? checkout.yearly * 12 : checkout.monthly}
                  {yearly ? " por ano" : " por mês"}
                </span>
              </div>
              <p className={styles.note}>{checkout.runs.toLocaleString("pt-BR")} execuções por mês. Cancele quando quiser.</p>
              <div className={styles.actions}>
                <Button
                  loading={pay.pending}
                  onClick={() =>
                    pay.run(() => {
                      dispatch({ type: "updateConnection", connection: { plan: checkout.id, billing, mode: "doable" } });
                      setCheckout(null);
                      onSubscribed?.();
                    })
                  }
                >
                  Assinar
                </Button>
                <Button variant="secondary" disabled={pay.pending} onClick={() => setCheckout(null)}>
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
