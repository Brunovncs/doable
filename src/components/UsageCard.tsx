import { Progress } from "@/components/arc/progress/progress";
import { texts } from "@/i18n";
import { formatUsd } from "@/lib/format";
import { href } from "@/lib/router";
import { useStoreSelector } from "@/state/context";
import { describeVia, monthSpend, usageSummary } from "@/state/metering";
import styles from "./UsageCard.module.css";

const t = texts({
  en: {
    label: "Current usage",
    change: "Change",
    monthSpend: "Spent this month",
    ofCap: (spent: string, cap: string) => `${spent} of ${cap}`,
    spent: (spent: string) => `${spent} spent this month`,
  },
  "pt-BR": {
    label: "Uso atual",
    change: "Trocar",
    monthSpend: "Gasto no mês",
    ofCap: (spent: string, cap: string) => `${spent} de ${cap}`,
    spent: (spent: string) => `${spent} gastos este mês`,
  },
  es: {
    label: "Uso actual",
    change: "Cambiar",
    monthSpend: "Gasto del mes",
    ofCap: (spent: string, cap: string) => `${spent} de ${cap}`,
    spent: (spent: string) => `${spent} gastados este mes`,
  },
});

/** Resumo do modo de execução atual e do quanto já foi usado. */
export function UsageCard() {
  const c = useStoreSelector(s => s.connection);
  if (!c.mode) return null;
  const s = t();

  return (
    <section className={styles.card} aria-label={s.label}>
      <div className={styles.head}>
        <span className={styles.via}>{describeVia(c)}</span>
        <a className={styles.link} href={href({ name: "connect" })}>
          {s.change}
        </a>
      </div>

      {c.mode === "openrouter" &&
        (c.openrouter.monthlyCap !== null ? (
          <Meter
            label={s.monthSpend}
            value={monthSpend(c)}
            max={c.openrouter.monthlyCap}
            text={s.ofCap(formatUsd(monthSpend(c)), formatUsd(c.openrouter.monthlyCap))}
          />
        ) : (
          <p className={styles.detail}>{s.spent(formatUsd(monthSpend(c)))}</p>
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
