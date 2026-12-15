import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// PWA offline shell for the laptop web build. Skipped inside the Capacitor
// Android app, where the bundled files already work offline and a service
// worker could pin a stale shell across APK updates.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const capacitor = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  if (!capacitor?.isNativePlatform?.()) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline shell is best-effort; the app itself still runs.
      });
    });
  }
}
