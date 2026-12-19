import { confirmDialog } from "../ui/dialogs";
import { useEffect, useState } from "react";
import { CalendarClock, RefreshCw } from "lucide-react";
import { checkClock, nextHeartbeat } from "../domain/clockGuard";
import { DB_OUTDATED_EVENT } from "../db/database";

const HEARTBEAT_KEY = "hisab.lastSeenAt";
export const UPDATE_READY_EVENT = "hisab:update-ready";
let waitingWorker: ServiceWorker | null = null;

export function setWaitingWorker(worker: ServiceWorker | null): void {
  waitingWorker = worker;
  if (worker) window.dispatchEvent(new CustomEvent(UPDATE_READY_EVENT));
}

/** Wrong-clock warning + "new version ready" banner. */
export function AppNotices({ hasUnsavedWork }: { hasUnsavedWork: () => boolean }) {
  const [clockMessage, setClockMessage] = useState("");
  const [updateReady, setUpdateReady] = useState(waitingWorker !== null);
  const [dbOutdated, setDbOutdated] = useState(false);

  useEffect(() => {
    const onOutdated = () => setDbOutdated(true);
    window.addEventListener(DB_OUTDATED_EVENT, onOutdated);
    return () => window.removeEventListener(DB_OUTDATED_EVENT, onOutdated);
  }, []);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const last = localStorage.getItem(HEARTBEAT_KEY);
      const result = checkClock(last, now);
      setClockMessage(result.suspicious ? result.messageBangla : "");
      // While suspicious, keep the old high-water mark so the warning stays.
      localStorage.setItem(HEARTBEAT_KEY, nextHeartbeat(last, now));
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onReady = () => setUpdateReady(true);
    window.addEventListener(UPDATE_READY_EVENT, onReady);
    return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
  }, []);

  function acceptClock() {
    // Owner confirms the new time is right (e.g. they fixed an old clock).
    localStorage.setItem(HEARTBEAT_KEY, new Date().toISOString());
    setClockMessage("");
  }

  async function applyUpdate() {
    if (
      hasUnsavedWork() &&
      !(await confirmDialog({
        title: "এখন আপডেট করবেন?",
        message: "আপডেটে অ্যাপ নতুন করে খুলবে, চলতি বিল মুছে যাবে।",
        confirmLabel: "আপডেট করুন",
      }))
    )
      return;
    if (waitingWorker) {
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => window.location.reload(),
        { once: true },
      );
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }

  if (!clockMessage && !updateReady && !dbOutdated) return null;
  return (
    <div className="space-y-2">
      {clockMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-dangerbg px-4 py-3"
        >
          <p className="flex items-start gap-2 text-lg font-semibold text-dangerink">
            <CalendarClock className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <span>{clockMessage}</span>
          </p>
          <button
            type="button"
            onClick={acceptClock}
            className="min-h-12 rounded-xl border border-line bg-card px-4 font-bold text-ink"
          >
            সময় ঠিক আছে
          </button>
        </div>
      ) : null}
      {dbOutdated ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dangerink bg-dangerbg px-4 py-3"
        >
          <p className="text-lg font-semibold text-dangerink">
            অ্যাপ অন্য ট্যাবে আপডেট হয়েছে। এই ট্যাবটি রিলোড করুন — তার আগে কিছু সেভ হবে না।
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-12 rounded-xl bg-dangerink px-5 font-bold text-white"
          >
            রিলোড করুন
          </button>
        </div>
      ) : null}
      {updateReady ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-accentsoft px-4 py-3">
          <p className="flex items-center gap-2 text-lg font-semibold text-accentdark">
            <RefreshCw className="h-6 w-6" aria-hidden="true" />
            অ্যাপের নতুন ভার্সন এসেছে
          </p>
          <button
            type="button"
            onClick={applyUpdate}
            className="min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
          >
            এখন আপডেট করুন
          </button>
        </div>
      ) : null}
    </div>
  );
}
