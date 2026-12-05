import page from "./page.module.css";
import styles from "./Welcome.module.css";

/**
 * O Doable roda as ações no computador da pessoa (agentes, IA local, MCPs, cofre de senhas): no navegador nada disso
 * existe, e em vez de fingir a tela diz onde abrir.
 */
export function DesktopOnly() {
  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true" />
          Doable
        </div>
        <header className={styles.hero}>
          <h1 className={page.title}>Abra o app do Doable</h1>
          <p className={page.lead}>O Doable resolve tarefas no seu computador, então ele só funciona no app para Windows. Esta página do navegador não roda nenhuma ação.</p>
        </header>
      </div>
    </main>
  );
}
