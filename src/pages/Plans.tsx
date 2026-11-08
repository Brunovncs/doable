import { PlanCards } from "@/components/PlanCards";
import { UsageCard } from "@/components/UsageCard";
import { useStore } from "@/state/context";
import page from "./page.module.css";

export function Plans() {
  const { state } = useStore();
  return (
    <div className={page.stack}>
      <header className={page.header}>
        <h1 className={page.title}>Planos do Agente do Doable</h1>
        <p className={page.lead}>Comece grátis. Assine quando precisar de mais execuções ou de tarefas mais longas.</p>
      </header>
      {state.connection.mode === "doable" && <UsageCard />}
      <PlanCards />
    </div>
  );
}
