import { useState, type FormEvent } from "react";
import { Check, CircleAlert, CircleCheck, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, LockKeyhole, MessageSquareText, ShieldCheck, Sun, TriangleAlert } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { PasswordField } from "@/components/arc/password-field/password-field";
import { Textarea } from "@/components/arc/textarea/textarea";
import type { InputAnswer } from "@/agent/control";
import type { Sky, Tone, Visual } from "@/data/types";
import { locale, texts } from "@/i18n";
import { pwnedCount, pwnedOutcome } from "@/lib/pwned";
import type { RunMessage } from "@/state/types";
import styles from "./Blocks.module.css";

const skyIcon: Record<Sky, typeof Sun> = { sun: Sun, partly: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, storm: CloudLightning, snow: CloudSnow };

const t = texts({
  en: {
    sun: "Sunny",
    partly: "Partly cloudy",
    cloud: "Cloudy",
    fog: "Fog",
    drizzle: "Drizzle",
    rain: "Rain",
    storm: "Storm",
    snow: "Snow",
    notSent: "You didn't send it.",
    hidden: "Hidden password",
    checkFailed: "Couldn't check right now. Check your internet and try again.",
    showPassword: "Show password",
    hidePassword: "Hide password",
    checking: "Checking",
    notNow: "Not now",
  },
  "pt-BR": {
    sun: "Sol",
    partly: "Sol e nuvens",
    cloud: "Nublado",
    fog: "Neblina",
    drizzle: "Garoa",
    rain: "Chuva",
    storm: "Tempestade",
    snow: "Neve",
    notSent: "Você não enviou.",
    hidden: "Senha escondida",
    checkFailed: "Não deu para consultar agora. Confira a internet e tente de novo.",
    showPassword: "Mostrar senha",
    hidePassword: "Esconder senha",
    checking: "Conferindo",
    notNow: "Agora não",
  },
  es: {
    sun: "Sol",
    partly: "Sol y nubes",
    cloud: "Nublado",
    fog: "Niebla",
    drizzle: "Llovizna",
    rain: "Lluvia",
    storm: "Tormenta",
    snow: "Nieve",
    notSent: "No lo enviaste.",
    hidden: "Contraseña oculta",
    checkFailed: "No se pudo consultar ahora. Revisa tu conexión a internet e inténtalo de nuevo.",
    showPassword: "Mostrar contraseña",
    hidePassword: "Ocultar contraseña",
    checking: "Revisando",
    notNow: "Ahora no",
  },
});

const badgeTone = (tone: Tone | undefined) => (tone === "success" || tone === "warning" || tone === "danger" ? tone : "neutral");

/** Um bloco visual da conversa: medidores, divisão do disco, lista curta ou veredito. */
export function VisualView({ visual }: { visual: Visual }) {
  switch (visual.type) {
    case "meters":
      return (
        <section className={styles.card} aria-label={visual.title}>
          <h3 className={styles.title}>{visual.title}</h3>
          <div className={styles.meters}>
            {visual.items.map(item => (
              <div key={item.label} className={styles.meter}>
                <div className={styles.meterHead}>
                  <span className={styles.meterLabel}>{item.label}</span>
                  <span className={styles.meterValue} data-tone={item.tone ?? "neutral"}>
                    {Math.round(item.percent)}%
                  </span>
                </div>
                {/* O Progress do Arc é de tarefa em andamento e tem uma cor só; aqui a cor diz se o uso preocupa. */}
                <div
                  className={styles.track}
                  role="meter"
                  aria-label={item.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(item.percent)}
                  aria-valuetext={`${Math.round(item.percent)}%, ${item.caption}`}
                >
                  <span className={styles.fill} data-tone={item.tone ?? "neutral"} style={{ width: `${Math.max(2, Math.min(100, item.percent))}%` }} />
                </div>
                <span className={styles.caption}>{item.caption}</span>
              </div>
            ))}
          </div>
        </section>
      );
    case "breakdown": {
      // O UsageMeter do Arc é de cota de plano, com textos fixos em inglês; aqui é só a divisão do espaço.
      const total = visual.segments.reduce((sum, s) => sum + s.value, 0) || 1;
      const amount = (v: number) => `${v.toLocaleString(locale(), { maximumFractionDigits: v < 10 ? 1 : 0 })} ${visual.unit}`;
      // Vários pedaços com a mesma cor (as pastas, todas "accent") ganham tons cada vez mais claros para se distinguir.
      const seen = new Map<string, number>();
      const shade = visual.segments.map(s => {
        const tone = s.tone ?? "neutral";
        const n = seen.get(tone) ?? 0;
        seen.set(tone, n + 1);
        return Math.min(n, 3);
      });
      return (
        <section className={styles.card} aria-label={visual.title}>
          <div className={styles.head}>
            <h3 className={styles.title}>{visual.title}</h3>
            {visual.caption && <span className={styles.caption}>{visual.caption}</span>}
          </div>
          <div className={styles.stack} role="img" aria-label={visual.segments.map(s => `${s.label}: ${amount(s.value)}`).join(", ")}>
            {visual.segments.map((s, i) => (
              <span key={s.label} className={styles.segment} data-tone={s.tone ?? "neutral"} data-shade={shade[i]} style={{ flexGrow: s.value }} />
            ))}
          </div>
          <ul className={styles.legend}>
            {visual.segments.map((s, i) => (
              <li key={s.label} className={styles.legendItem}>
                <span className={styles.swatch} data-tone={s.tone ?? "neutral"} data-shade={shade[i]} aria-hidden="true" />
                <span className={styles.legendText}>
                  <span className={styles.legendLabel} title={s.label}>
                    {s.label}
                  </span>
                  <span className={styles.legendValue}>
                    {amount(s.value)} <span className={styles.caption}>{Math.round((s.value / total) * 100)}%</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    case "list":
      return (
        <section className={styles.card} aria-label={visual.title}>
          <div className={styles.head}>
            <h3 className={styles.title}>{visual.title}</h3>
            {visual.caption && <span className={styles.caption}>{visual.caption}</span>}
          </div>
          <ul className={styles.rows}>
            {visual.items.map((item, i) => (
              <li key={`${item.label}-${i}`} className={styles.row}>
                <span className={styles.rowText}>
                  <span className={styles.rowLabel}>{item.label}</span>
                  {item.meta && <span className={styles.caption}>{item.meta}</span>}
                </span>
                {item.badge && (
                  <Badge tone={badgeTone(item.tone)} size="sm" dot>
                    {item.badge}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      );
    case "bars": {
      const max = Math.max(1, ...visual.items.map(i => i.value));
      return (
        <section className={styles.card} aria-label={visual.title}>
          <div className={styles.head}>
            <h3 className={styles.title}>{visual.title}</h3>
            {visual.caption && <span className={styles.caption}>{visual.caption}</span>}
          </div>
          <ol className={styles.bars} role="img" aria-label={visual.items.map(i => `${i.label}: ${i.display ?? i.value}`).join(", ")}>
            {visual.items.map((item, i) => (
              <li key={`${item.label}-${i}`} className={styles.bar}>
                <span className={styles.barValue}>{item.value ? (item.display ?? item.value) : ""}</span>
                <span className={styles.barTrack}>
                  <span className={styles.barFill} data-tone={item.tone ?? "neutral"} style={{ height: `${item.value ? Math.max(4, (item.value / max) * 100) : 0}%` }} />
                </span>
                <span className={styles.barLabel}>{item.label}</span>
              </li>
            ))}
          </ol>
        </section>
      );
    }
    case "forecast": {
      const top = Math.max(...visual.days.map(d => d.max));
      const bottom = Math.min(...visual.days.map(d => d.min));
      const span = Math.max(1, top - bottom);
      return (
        <section className={styles.card} aria-label={visual.title}>
          <div className={styles.head}>
            <h3 className={styles.title}>{visual.title}</h3>
            {visual.caption && <span className={styles.caption}>{visual.caption}</span>}
          </div>
          <ul className={styles.days}>
            {visual.days.map(day => {
              const Icon = skyIcon[day.sky];
              return (
                <li key={day.label} className={styles.day}>
                  <span className={styles.dayName}>{day.label}</span>
                  <span className={styles.daySky}>
                    <Icon size={20} strokeWidth={1.75} className={styles.dayIcon} data-sky={day.sky} aria-hidden="true" />
                    <span className={styles.daySkyText}>{t()[day.sky]}</span>
                  </span>
                  <span className={styles.dayRain} data-high={(day.rain ?? 0) >= 60 || (day.rainMm ?? 0) >= 10 || undefined}>
                    {day.rain !== undefined
                      ? day.rain >= 10
                        ? `${Math.round(day.rain)}%`
                        : ""
                      : day.rainMm !== undefined && day.rainMm >= 0.5
                        ? `${day.rainMm.toLocaleString(locale(), { maximumFractionDigits: day.rainMm < 10 ? 1 : 0 })} mm`
                        : ""}
                  </span>
                  <span className={styles.dayMin}>{Math.round(day.min)}°</span>
                  {/* A faixa mostra onde a máxima e a mínima do dia caem dentro da semana inteira. */}
                  <span className={styles.dayRange} aria-hidden="true">
                    <span style={{ left: `${((day.min - bottom) / span) * 100}%`, right: `${100 - ((day.max - bottom) / span) * 100}%` }} />
                  </span>
                  <span className={styles.dayMax}>{Math.round(day.max)}°</span>
                </li>
              );
            })}
          </ul>
        </section>
      );
    }
    case "verdict": {
      const Icon = visual.tone === "success" ? CircleCheck : visual.tone === "danger" ? CircleAlert : visual.tone === "warning" ? TriangleAlert : ShieldCheck;
      return (
        <section className={styles.verdict} data-tone={visual.tone} aria-label={visual.title}>
          <Icon size={24} strokeWidth={1.75} className={styles.verdictIcon} aria-hidden="true" />
          <div className={styles.verdictText}>
            <h3 className={styles.verdictTitle}>{visual.title}</h3>
            <p className={styles.verdictDetail}>{visual.detail}</p>
          </div>
        </section>
      );
    }
  }
}

type InputMessage = Extract<RunMessage, { kind: "input" }>;

/**
 * Um pedido no meio da execução. A senha vive só no estado deste componente: é conferida aqui (k-anonimato),
 * apagada logo depois, e para fora sai apenas a contagem.
 */
export function InputView({ message, onAnswer }: { message: InputMessage; onAnswer: (answer: InputAnswer | null) => void }) {
  const { field } = message;
  const secret = field.kind === "secret";
  const Icon = secret ? LockKeyhole : MessageSquareText;

  if (message.status !== "pending") {
    return (
      <section className={styles.input} data-status={message.status} aria-label={field.title}>
        <div className={styles.inputHead}>
          <Icon size={20} strokeWidth={1.75} className={styles.inputIcon} aria-hidden="true" />
          <div className={styles.inputText}>
            <h3 className={styles.title}>{field.title}</h3>
            {message.status === "cancelled" ? (
              <p className={styles.caption}>{t().notSent}</p>
            ) : secret ? (
              <p className={styles.masked} aria-label={t().hidden}>
                {message.shown}
              </p>
            ) : (
              <p className={styles.sent}>{message.shown}</p>
            )}
          </div>
        </div>
        {message.outcome && (
          <div>
            <Badge tone={badgeTone(message.outcome.tone)} size="sm" icon={message.outcome.tone === "success" ? <Check size={12} strokeWidth={2} /> : <CircleAlert size={12} strokeWidth={2} />}>
              {message.outcome.text}
            </Badge>
          </div>
        )}
      </section>
    );
  }

  return <PendingInput message={message} onAnswer={onAnswer} />;
}

function PendingInput({ message, onAnswer }: { message: InputMessage; onAnswer: (answer: InputAnswer | null) => void }) {
  const { field } = message;
  const secret = field.kind === "secret";
  const [value, setValue] = useState("");
  // Ou a pessoa está digitando (talvez depois de uma consulta que falhou), ou a senha está sendo conferida.
  const [entry, setEntry] = useState<{ status: "editing"; error?: string } | { status: "checking" }>({ status: "editing" });
  const busy = entry.status === "checking";
  const error = entry.status === "editing" ? entry.error : undefined;
  const Icon = secret ? LockKeyhole : MessageSquareText;
  const s = t();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text || busy) return;
    if (!secret) {
      onAnswer({ shown: text });
      return;
    }
    setEntry({ status: "checking" });
    try {
      const count = await pwnedCount(value);
      setValue("");
      onAnswer({ shown: "••••••••••", count, outcome: pwnedOutcome(count) });
    } catch {
      setEntry({ status: "editing", error: s.checkFailed });
    }
  };

  return (
    <form className={styles.input} data-status="pending" data-secret={secret || undefined} aria-label={field.title} onSubmit={submit}>
      <div className={styles.inputHead}>
        <Icon size={20} strokeWidth={1.75} className={styles.inputIcon} aria-hidden="true" />
        <div className={styles.inputText}>
          <h3 className={styles.title}>{field.title}</h3>
          <p className={styles.detail}>{field.detail}</p>
        </div>
      </div>

      {secret ? (
        <PasswordField
          label={field.label}
          value={value}
          onChange={e => setValue(e.target.value)}
          autoComplete="off"
          autoFocus
          disabled={busy}
          messages={{ showPassword: s.showPassword, hidePassword: s.hidePassword }}
        />
      ) : (
        <Textarea label={field.label} value={value} onChange={e => setValue(e.target.value)} placeholder={field.placeholder} rows={4} autoFocus />
      )}

      <p className={styles.note}>
        <ShieldCheck size={16} strokeWidth={1.75} className={styles.noteIcon} aria-hidden="true" />
        <span>{field.note}</span>
      </p>

      {error && <Alert tone="danger" title={error} />}

      <div className={styles.actions}>
        <Button type="submit" disabled={!value.trim() || busy}>
          {busy ? s.checking : field.submitLabel}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => onAnswer(null)}>
          {s.notNow}
        </Button>
      </div>
    </form>
  );
}
