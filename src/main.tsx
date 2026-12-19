import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { setWaitingWorker } from "./components/AppNotices";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "@fontsource/noto-sans-bengali/bengali-400.css";
import "@fontsource/noto-sans-bengali/bengali-600.css";
import "@fontsource/noto-sans-bengali/bengali-700.css";
import "./index.css";
import { installLanguage } from "./i18n";

// Must run before React renders so English mode never flashes Bangla.
installLanguage();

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
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          // A new build waits until the owner taps "update" (never mid-bill).
          if (registration.waiting && navigator.serviceWorker.controller) {
            setWaitingWorker(registration.waiting);
          }
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker?.addEventListener("statechange", () => {
              if (
                worker.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                setWaitingWorker(worker);
              }
            });
          });
          window.setInterval(
            () => void registration.update().catch(() => undefined),
            60 * 60 * 1000,
          );
        })
        .catch(() => {
          // Offline shell is best-effort; the app itself still runs.
        });
    });
  }
}
