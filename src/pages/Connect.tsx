import { useState } from "react";
import { TitleWithInfo } from "@/components/InfoTip";
import { ModePicker } from "@/components/ModePicker";
import { ModeSetup } from "@/components/ModeSetup";
import { UsageCard } from "@/components/UsageCard";
import type { ExecMode } from "@/data/connections";
import { useStore } from "@/state/context";
import page from "./page.module.css";

export function Connect() {
  const { state } = useStore();
  const [mode, setMode] = useState<ExecMode>(state.connection.mode ?? "doable");

  return (
    <div className={`${page.stack} ${page.narrow}`}>
      <header className={page.header}>
        <TitleWithInfo
          as="h1"
          className={page.title}
          title="Como as ações rodam"
          info="Escolha quem executa os botões e quem paga pelos modelos. Os botões e o marketplace são os mesmos em qualquer opção."
        />
      </header>

      <UsageCard />

      <section className={page.section} aria-labelledby="choose">
        <h2 id="choose" className={page.sectionTitle}>
          Opções
        </h2>
        <ModePicker value={mode} onChange={setMode} />
      </section>

      <section className={page.section} aria-label="Configurar a opção escolhida">
        <ModeSetup key={mode} mode={mode} />
      </section>
    </div>
  );
}
