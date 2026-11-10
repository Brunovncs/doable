import { Progress } from "@/components/arc/progress/progress";
import { planById } from "@/data/connections";
import { formatUsd } from "@/lib/format";
import { href } from "@/lib/router";
import { useStore } from "@/state/context";
import { describeVia, formatPercent, usageSummary } from "@/state/metering";
import styles from "./UsageCard.module.css";

/** Resumo do modo de execução atual e do quanto já foi usado. */
export function UsageCard({ showLinks = false }: { showLinks?: boolean }) {
  const { state } = useStore();
  const c = state.connection;
  if (!c.mode) return null;

  return (
    <section className={styles.card} aria-label="Uso atual">
      <div className={styles.head}>
        <div className={styles.text}>
          <span className={styles.label}>As ações rodam com</span>
          <span className={styles.via}>{describeVia(c)}</span>
        </div>
        {showLinks && (
          <div className={styles.links}>
            {c.mode === "doable" && (
              <a className={styles.link} href={href({ name: "plans" })}>
                Ver planos
              </a>
            )}
            <a className={styles.link} href={href({ name: "connect" })}>
              Trocar
            </a>
          </div>
        )}
      </div>

      {c.mode === "doable" && (
        <Meter
          label="Execuções do mês"
          value={c.runsUsed}
          max={planById.get(c.plan)?.runs ?? 0}
          text={`${c.runsUsed.toLocaleString("pt-BR")} de ${(planById.get(c.plan)?.runs ?? 0).toLocaleString("pt-BR")} usadas`}
        />
      )}
      {c.mode === "chatgpt" && (
        <Meter
          label="Uso semanal do seu plano pelo Doable"
          value={c.chatgpt.usedPercent}
          max={c.chatgpt.capPercent}
          text={`${formatPercent(c.chatgpt.usedPercent)} de ${c.chatgpt.capPercent}% permitidos`}
        />
      )}
      {c.mode === "openrouter" && (
        <Meter
          label="Gasto no mês"
          value={c.openrouter.spent}
          max={c.openrouter.monthlyCap}
          text={`${formatUsd(c.openrouter.spent)} de ${formatUsd(c.openrouter.monthlyCap)} · saldo ${formatUsd(c.openrouter.balance)}`}
        />
      )}
      {(c.mode === "byok" || c.mode === "external" || c.mode === "local") && usageSummary(c) && <p className={styles.detail}>{usageSummary(c)}</p>}
    </section>
  );
}

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <div className={styles.meter}>
      <div className={styles.meterHead}>
        <span>{label}</span>
        <span className={styles.meterValue}>{text}</span>
      </div>
      <Progress value={Math.min(value, max)} max={max} aria-label={label} />
    </div>
  );
}
