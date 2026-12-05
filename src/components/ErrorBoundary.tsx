import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import page from "@/pages/page.module.css";
import styles from "@/pages/Welcome.module.css";

/**
 * Um erro ao desenhar qualquer tela deixaria a janela inteira em branco. Aqui ele vira uma tela com saída: recarregar
 * ou voltar ao início. Trocar de página (o endereço muda) também tenta de novo, porque o erro pode ser só daquela tela.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erro ao desenhar a tela", error, info.componentStack);
  }

  componentDidMount() {
    window.addEventListener("hashchange", this.retry);
  }

  componentWillUnmount() {
    window.removeEventListener("hashchange", this.retry);
  }

  retry = () => {
    if (this.state.failed) this.setState({ failed: false });
  };

  home = () => {
    if (window.location.hash === "#/") this.retry();
    else window.location.hash = "#/";
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className={styles.screen}>
        <div className={styles.column}>
          <div className={styles.brand}>
            <span className={styles.mark} aria-hidden="true" />
            Doable
          </div>
          <header className={styles.hero} role="alert">
            <h1 className={page.title}>Algo deu errado nesta tela</h1>
            <p className={page.lead}>O Doable encontrou um problema para mostrar esta página. Suas ações, coleções e o histórico continuam guardados.</p>
          </header>
          <div className={styles.readyActions}>
            <Button onClick={() => window.location.reload()}>Recarregar</Button>
            <Button variant="secondary" onClick={this.home}>
              Voltar ao início
            </Button>
          </div>
        </div>
      </main>
    );
  }
}
