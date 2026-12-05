// Primeiro: as chaves salvas com o nome antigo (Doable) mudam antes de qualquer leitura.
import "./state/legacy";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// As fontes vêm junto com o app: buscar no Google a cada abertura contradiz a promessa de privacidade.
import "@fontsource/geist/latin-400.css";
import "@fontsource/geist/latin-500.css";
import "@fontsource/geist/latin-ext-400.css";
import "@fontsource/geist/latin-ext-500.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-ext-400.css";
import "@fontsource/inter/latin-ext-500.css";
import "@/components/arc/foundation.css";
import "./index.css";
import { desktop } from "./agent/bridge";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LangRoot } from "./i18n/LangRoot";
import { initLanguage } from "./i18n/language";
import { DesktopOnly } from "./pages/DesktopOnly";
import { StoreProvider } from "./state/store";

// O idioma vem antes da primeira tela (o do instalador, lido do registro), para ela não abrir em outro e trocar.
void initLanguage().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        {desktop ? (
          <StoreProvider>
            <LangRoot>
              <App />
            </LangRoot>
          </StoreProvider>
        ) : (
          <DesktopOnly />
        )}
      </ErrorBoundary>
    </StrictMode>,
  ),
);
