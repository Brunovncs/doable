import { Progress } from "@/components/arc/progress/progress";
import { formatUsd } from "@/lib/format";
import { href } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import { describeVia, monthSpend, usageSummary } from "@/state/metering";
import styles from "./UsageCard.module.css";

/** Resumo do modo de execução atual e do quanto já foi usado. */
export function UsageCard() {
  const c = useStoreSelector(s => s.connection);
  if (!c.mode) return null;

  return (
    <section className={styles.card} aria-label="Uso atual">
      <div className={styles.head}>
        <span className={styles.via}>{describeVia(c)}</span>
        <a className={styles.link} href={href({ name: "connect" })}>
          Trocar
        </a>
      </div>

      {c.mode === "openrouter" &&
        (c.openrouter.monthlyCap !== null ? (
          <Meter
            label="Gasto no mês"
            value={monthSpend(c)}
            max={c.openrouter.monthlyCap}
            text={`${formatUsd(monthSpend(c))} de ${formatUsd(c.openrouter.monthlyCap)}`}
          />
        ) : (
          <p className={styles.detail}>{`${formatUsd(monthSpend(c))} gastos este mês`}</p>
        ))}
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
