import { useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { ModeSetup } from "@/components/ModeSetup";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { modes, type ExecMode } from "@/data/connections";
import { navigate } from "@/lib/router";
import page from "./page.module.css";
import styles from "./Welcome.module.css";

/** Os dois caminhos de quem nunca mexeu com IA. O resto fica atrás de "conecte o seu próprio agente". */
const main: { value: ExecMode; label: string; description: string; badge?: string }[] = [
  { value: "doable", label: "Assinar o Doable", description: "Funciona na hora, sem instalar nada. Comece grátis e assine se usar muito.", badge: "Recomendado" },
  { value: "chatgpt", label: "Conectar meu ChatGPT", description: "Já paga o ChatGPT Plus ou Pro? As ações usam o seu plano, sem custo extra." },
];
const own = modes.filter(m => !main.some(o => o.value === m.id));

/** Primeira abertura: escolher como as ações vão rodar. */
export function Welcome() {
  const [mode, setMode] = useState<ExecMode>("doable");
  const [step, setStep] = useState<"choose" | "setup">("choose");
  const [showOwn, setShowOwn] = useState(false);

  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true" />
          Doable
        </div>

        {step === "choose" ? (
          <>
            <header className={page.header}>
              <h1 className={page.title}>Make anything doable.</h1>
              <p className={page.lead}>Cada botão do Doable resolve um problema: analisar o PC, checar um golpe, organizar arquivos. Para começar, escolha como ele vai trabalhar.</p>
            </header>

            <RadioCards
              aria-label="Como começar"
              layout="grid"
              minColumnWidth={260}
              value={mode}
              onValueChange={v => setMode(v as ExecMode)}
              options={main.map(o => ({
                value: o.value,
                label: o.label,
                description: o.description,
                meta: o.badge ? (
                  <Badge tone="info" size="sm">
                    {o.badge}
                  </Badge>
                ) : undefined,
              }))}
            />

            <section className={styles.own}>
              <button type="button" className={styles.ownToggle} aria-expanded={showOwn} onClick={() => setShowOwn(v => !v)}>
                Ou conecte o seu próprio agente
                <ChevronDown size={16} strokeWidth={1.75} className={styles.chevron} data-open={showOwn} aria-hidden="true" />
              </button>
              {showOwn && (
                <RadioCards
                  aria-label="Outros jeitos de rodar as ações"
                  layout="list"
                  value={mode}
                  onValueChange={v => setMode(v as ExecMode)}
                  options={own.map(m => ({
                    value: m.id,
                    label: m.name,
                    description: m.summary,
                    meta: (
                      <Badge tone="neutral" size="sm">
                        {m.badge}
                      </Badge>
                    ),
                  }))}
                />
              )}
            </section>

            <div className={styles.actions}>
              <Button onClick={() => setStep("setup")}>Continuar</Button>
              <p className={styles.hint}>Dá para trocar depois em Configurações.</p>
            </div>
          </>
        ) : (
          <>
            <button type="button" className={page.back} onClick={() => setStep("choose")}>
              <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
              Outras opções
            </button>
            <ModeSetup mode={mode} onDone={() => navigate({ name: "home" })} />
          </>
        )}
      </div>
    </main>
  );
}
