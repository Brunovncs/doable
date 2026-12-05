import { useState } from "react";
import { ModePicker } from "@/components/ModePicker";
import { ModeSetup } from "@/components/ModeSetup";
import type { ExecMode } from "@/data/connections";
import { texts } from "@/i18n";
import { store } from "@/state/storeRef";
import page from "./page.module.css";

const t = texts({
  en: { title: "Your AI", configure: "Set up the chosen option" },
  "pt-BR": { title: "Sua IA", configure: "Configurar a opção escolhida" },
  es: { title: "Tu IA", configure: "Configurar la opción elegida" },
});

export function Connect() {
  // Só a escolha inicial: a tela não precisa renderizar de novo a cada mudança do estado.
  const [mode, setMode] = useState<ExecMode>(() => store().get().connection.mode ?? "external");
  const s = t();

  return (
    <div className={`${page.stack} ${page.narrow}`}>
      <header className={page.header}>
        <h1 className={page.title}>{s.title}</h1>
      </header>

      <ModePicker value={mode} onChange={setMode} />

      <section className={page.section} aria-label={s.configure}>
        <ModeSetup key={mode} mode={mode} />
      </section>
    </div>
  );
}
