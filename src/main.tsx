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
import { DesktopOnly } from "./pages/DesktopOnly";
import { StoreProvider } from "./state/store";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      {desktop ? (
        <StoreProvider>
          <App />
        </StoreProvider>
      ) : (
        <DesktopOnly />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
