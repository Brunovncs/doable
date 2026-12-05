import { useState } from "react";
import { ModePicker } from "@/components/ModePicker";
import { ModeSetup } from "@/components/ModeSetup";
import type { ExecMode } from "@/data/connections";
import { store } from "@/state/storeRef";
import page from "./page.module.css";

export function Connect() {
  // Só a escolha inicial: a tela não precisa renderizar de novo a cada mudança do estado.
  const [mode, setMode] = useState<ExecMode>(() => store().get().connection.mode ?? "external");

  return (
    <div className={`${page.stack} ${page.narrow}`}>
      <header className={page.header}>
        <h1 className={page.title}>Sua IA</h1>
      </header>

      <ModePicker value={mode} onChange={setMode} />

      <section className={page.section} aria-label="Configurar a opção escolhida">
        <ModeSetup key={mode} mode={mode} />
      </section>
    </div>
  );
}
