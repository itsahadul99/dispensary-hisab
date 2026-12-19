import { CheckCircle2, AlertTriangle, X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Short feedback that does not push the page around. Every toast
 * auto-expires (errors get longer) and all toasts clear on route change,
 * so a stale error never follows the shopkeeper to the next screen or
 * sits over its heading.
 */
export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

let push: ((t: Omit<ToastItem, "id">) => void) | null = null;
let counter = 0;

export function toast(message: string, tone: ToastTone = "success"): void {
  push?.({ message, tone });
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    push = (t) => {
      const id = ++counter;
      setItems((prev) => [...prev.slice(-2), { ...t, id }]);
      window.setTimeout(
        () => setItems((prev) => prev.filter((x) => x.id !== id)),
        t.tone === "error" ? 6000 : 2500,
      );
    };
    const clearOnNavigate = () => setItems([]);
    window.addEventListener("hashchange", clearOnNavigate);
    return () => {
      push = null;
      window.removeEventListener("hashchange", clearOnNavigate);
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-3 lg:bottom-6"
    >
      {items.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={`${t.tone === "error" ? "pointer-events-auto" : "pointer-events-none"} flex w-full max-w-md items-start gap-3 rounded-2xl border-2 px-4 py-2.5 shadow-lg ${
            t.tone === "error"
              ? "border-dangerink bg-dangerbg text-dangerink"
              : "border-accent bg-accentsoft text-accentdark"
          }`}
        >
          {t.tone === "error" ? (
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
          )}
          <p className="flex-1 text-lg font-bold">{t.message}</p>
          {t.tone === "error" ? (
          <button
            type="button"
            aria-label="বন্ধ করুন"
            onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
            className="grid min-h-12 min-w-12 place-items-center"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
