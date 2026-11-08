import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ModePicker } from "@/components/ModePicker";
import { ModeSetup } from "@/components/ModeSetup";
import { Button } from "@/components/arc/button/button";
import type { ExecMode } from "@/data/connections";
import { navigate } from "@/lib/router";
import page from "./page.module.css";
import styles from "./Welcome.module.css";

/** Primeira abertura: escolher como as ações vão rodar. */
export function Welcome() {
  const [mode, setMode] = useState<ExecMode>("doable");
  const [step, setStep] = useState<"choose" | "setup">("choose");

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
              <p className={page.lead}>
                Cada botão do Doable resolve um problema: analisar o PC, checar um golpe, organizar arquivos. Antes, escolha quem vai fazer o trabalho por você.
              </p>
            </header>
            <ModePicker value={mode} onChange={setMode} />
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
