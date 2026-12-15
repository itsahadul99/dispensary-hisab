import { useCallback, useEffect, useState } from "react";
import { ensureEventBackfill } from "../db/eventService";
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
  const [dbError, setDbError] = useState("");

  useEffect(() => {
    // Open/migrate the offline DB, seed demo on first run, and backfill
    // the Phase 7 event ledger for pre-existing data. A failure here is
    // shown as a recovery screen, never as a blank app.
    void (async () => {
      try {
        await ensureSeedData();
        await ensureEventBackfill();
      } catch (error) {
        setDbError(
          error instanceof Error
            ? error.message
            : "ডাটাবেস খোলা যাচ্ছে না",
        );
      }
    })();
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

  if (dbError) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 p-5">
        <section className="space-y-4 rounded-2xl border border-line bg-card p-5">
          <h1 className="text-2xl font-bold text-ink">
            ডাটাবেস খোলা যাচ্ছে না
          </h1>
          <p className="text-lg text-ink2">
            দোকানের হিসাব এই ডিভাইসেই আছে — এখনই অ্যাপ মুছবেন না বা ব্রাউজারের
            ডাটা পরিষ্কার করবেন না, তাতে হিসাব মুছে যেতে পারে। অ্যাপ বন্ধ করে
            আবার খুলুন। বারবার হলে ব্যাকআপ ফাইল থেকে রিস্টোর করতে হবে।
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-14 rounded-xl bg-accent px-6 text-lg font-bold text-white"
          >
            আবার চেষ্টা করুন
          </button>
          <details className="text-base text-ink3">
            <summary className="cursor-pointer font-semibold">
              কারিগরি বিবরণ
            </summary>
            <p className="mt-2 break-words">{dbError}</p>
          </details>
        </section>
      </main>
    );
  }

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
