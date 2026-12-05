import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/arc/button/button";
import { texts } from "@/i18n";
import page from "@/pages/page.module.css";
import styles from "@/pages/Welcome.module.css";

const t = texts({
  en: {
    title: "Something went wrong on this screen",
    lead: "OpenDoo ran into a problem showing this page. Your actions, collections and history are still saved.",
    reload: "Reload",
    home: "Back to home",
  },
  "pt-BR": {
    title: "Algo deu errado nesta tela",
    lead: "O OpenDoo encontrou um problema para mostrar esta página. Suas ações, coleções e o histórico continuam guardados.",
    reload: "Recarregar",
    home: "Voltar ao início",
  },
  es: {
    title: "Algo salió mal en esta pantalla",
    lead: "OpenDoo tuvo un problema para mostrar esta página. Tus acciones, colecciones y el historial siguen guardados.",
    reload: "Recargar",
    home: "Volver al inicio",
  },
});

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
    const s = t();
    return (
      <main className={styles.screen}>
        <div className={styles.column}>
          <div className={styles.brand}>
            <span className={styles.mark} aria-hidden="true" />
            OpenDoo
          </div>
          <header className={styles.hero} role="alert">
            <h1 className={page.title}>{s.title}</h1>
            <p className={page.lead}>{s.lead}</p>
          </header>
          <div className={styles.readyActions}>
            <Button onClick={() => window.location.reload()}>{s.reload}</Button>
            <Button variant="secondary" onClick={this.home}>
              {s.home}
            </Button>
          </div>
        </div>
      </main>
    );
  }
}
