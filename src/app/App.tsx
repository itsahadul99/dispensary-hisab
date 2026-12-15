import { useCallback, useEffect, useState } from "react";
import { ensureSeedData } from "../db/seed";
import type { AppScreen } from "../domain/types";
import { CashShellView } from "../features/cash/CashShellView";
import { HomeView } from "../features/home/HomeView";
import { PurchaseShellView } from "../features/purchase/PurchaseShellView";
import { ReportsShellView } from "../features/reports/ReportsShellView";
import { SaleShellView } from "../features/sale/SaleShellView";
import { SettingsShellView } from "../features/settings/SettingsShellView";
import { StockShellView } from "../features/stock/StockShellView";
import { SuppliersShellView } from "../features/suppliers/SuppliersShellView";
import { AppShell } from "./AppShell";
import {
  isValidScreenHash,
  parseHashDetail,
  parseHashToScreen,
  screenToHash,
} from "./hashRoute";

export function App() {
  // Initial screen comes from the URL hash, so refresh/reopen restores it.
  const [activeScreen, setActiveScreen] = useState<AppScreen>(() =>
    parseHashToScreen(window.location.hash),
  );
  const [detail, setDetail] = useState<string | null>(() =>
    parseHashDetail(window.location.hash),
  );

  useEffect(() => {
    void ensureSeedData();
  }, []);

  useEffect(() => {
    // Normalize an empty/invalid hash to #/home without a history entry.
    if (!isValidScreenHash(window.location.hash)) {
      window.history.replaceState(null, "", screenToHash("home"));
    }
    const onHashChange = () => {
      setActiveScreen(parseHashToScreen(window.location.hash));
      setDetail(parseHashDetail(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = useCallback((screen: AppScreen, nextDetail?: string) => {
    const hash = screenToHash(screen, nextDetail);
    if (window.location.hash === hash) {
      setActiveScreen(screen);
      setDetail(nextDetail ?? null);
    } else {
      // Setting the hash adds a history entry; hashchange syncs the screen,
      // so browser back/forward moves between screens.
      window.location.hash = hash;
    }
  }, []);

  const goHome = useCallback(() => navigate("home"), [navigate]);

  return (
    <AppShell activeScreen={activeScreen} onNavigate={navigate}>
      {activeScreen === "home" && <HomeView onNavigate={navigate} />}
      {activeScreen === "sale" && <SaleShellView onBack={goHome} />}
      {activeScreen === "stock" && (
        <StockShellView key={detail ?? "all"} onBack={goHome} initialFilter={detail} />
      )}
      {activeScreen === "purchase" && <PurchaseShellView onBack={goHome} />}
      {activeScreen === "cash" && <CashShellView onBack={goHome} />}
      {activeScreen === "suppliers" && <SuppliersShellView onBack={goHome} />}
      {activeScreen === "reports" && (
        <ReportsShellView key={detail ?? "summary"} onBack={goHome} initialDetail={detail} />
      )}
      {activeScreen === "settings" && <SettingsShellView onBack={goHome} onNavigate={navigate} />}
    </AppShell>
  );
}
