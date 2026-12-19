import { DialogHost } from "../ui/dialogs";
import { ToastHost } from "../ui/toast";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { ensureEventBackfill } from "../db/eventService";
import { ensureSeedData } from "../db/seed";
import { deletePendingShopDatabases } from "../db/shopService";
import type { AppScreen } from "../domain/types";
import { HomeView } from "../features/home/HomeView";
import { LockGate } from "../components/LockGate";
import { registerBackButton, requestPersistentStorage } from "../platform/platform";
import { confirmLeave } from "./dirtyGuard";

// Heavy screens load on demand so a cheap phone opens Home fast. The
// service worker precaches every chunk, so they still work offline.
const SaleShellView = lazy(() =>
  import("../features/sale/SaleShellView").then((m) => ({ default: m.SaleShellView })),
);
const StockShellView = lazy(() =>
  import("../features/stock/StockShellView").then((m) => ({ default: m.StockShellView })),
);
const PurchaseShellView = lazy(() =>
  import("../features/purchase/PurchaseShellView").then((m) => ({ default: m.PurchaseShellView })),
);
const CashShellView = lazy(() =>
  import("../features/cash/CashShellView").then((m) => ({ default: m.CashShellView })),
);
const SuppliersShellView = lazy(() =>
  import("../features/suppliers/SuppliersShellView").then((m) => ({ default: m.SuppliersShellView })),
);
const ReportsShellView = lazy(() =>
  import("../features/reports/ReportsShellView").then((m) => ({ default: m.ReportsShellView })),
);
const SettingsShellView = lazy(() =>
  import("../features/settings/SettingsShellView").then((m) => ({ default: m.SettingsShellView })),
);
import { AppShell } from "./AppShell";
import {
  isValidScreenHash,
  parseHashDetail,
  parseHashToScreen,
  screenToHash,
} from "./hashRoute";

// Prefetch the other screens once the first paint is done, so switching
// screens never flashes "লোড হচ্ছে…" on a cheap phone.
function prefetchScreens() {
  const load = () => {
    void import("../features/sale/SaleShellView");
    void import("../features/stock/StockShellView");
    void import("../features/purchase/PurchaseShellView");
    void import("../features/cash/CashShellView");
    void import("../features/suppliers/SuppliersShellView");
    void import("../features/reports/ReportsShellView");
    void import("../features/settings/SettingsShellView");
  };
  const idle = (
    window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
    }
  ).requestIdleCallback;
  if (idle) idle(load, { timeout: 3000 });
  else window.setTimeout(load, 1500);
}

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
        await deletePendingShopDatabases();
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

  const navigate = useCallback(async (screen: AppScreen, nextDetail?: string) => {
    if (
      screen !== parseHashToScreen(window.location.hash) &&
      !(await confirmLeave())
    ) {
      return;
    }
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

  // Ask the browser to keep shop data from being evicted (best effort).
  useEffect(() => {
    void requestPersistentStorage();
    prefetchScreens();
  }, []);

  // Android back: go Home first, only minimize from Home. Never drop a bill.
  const screenRef = useRef(activeScreen);
  screenRef.current = activeScreen;
  useEffect(
    () =>
      registerBackButton(() => {
        if (screenRef.current === "home") return false;
        navigate("home");
        return true;
      }),
    [navigate],
  );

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
    <LockGate>
    <>
    <AppShell activeScreen={activeScreen} onNavigate={navigate}>
      <Suspense
        fallback={
          <p className="p-6 text-center text-lg text-ink2">লোড হচ্ছে…</p>
        }
      >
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
      </Suspense>
    </AppShell>
    <DialogHost />
    <ToastHost />
    </>
    </LockGate>
  );
}
