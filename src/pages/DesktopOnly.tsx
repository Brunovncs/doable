import { texts } from "@/i18n";
import page from "./page.module.css";
import styles from "./Welcome.module.css";

const t = texts({
  en: {
    title: "Open the OpenDoo app",
    lead: "OpenDoo handles tasks on your computer, so it only works in the Windows app. This browser page doesn't run any actions.",
  },
  "pt-BR": {
    title: "Abra o app do OpenDoo",
    lead: "O OpenDoo resolve tarefas no seu computador, então ele só funciona no app para Windows. Esta página do navegador não roda nenhuma ação.",
  },
  es: {
    title: "Abre la app de OpenDoo",
    lead: "OpenDoo resuelve tareas en tu computadora, así que solo funciona en la app para Windows. Esta página del navegador no ejecuta ninguna acción.",
  },
});

/**
 * O OpenDoo roda as ações no computador da pessoa (agentes, IA local, MCPs, cofre de senhas): no navegador nada disso
 * existe, e em vez de fingir a tela diz onde abrir.
 */
export function DesktopOnly() {
  const s = t();
  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true" />
          OpenDoo
        </div>
        <header className={styles.hero}>
          <h1 className={page.title}>{s.title}</h1>
          <p className={page.lead}>{s.lead}</p>
        </header>
      </div>
    </main>
  );
}
