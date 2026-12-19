import { useState, type ReactNode } from "react";
import { getHideSensitive, isPinEnabled } from "../platform/pinStore";
import { LockScreen } from "./LockGate";
import { useEscape } from "../ui/useEscape";
import { ModalPortal } from "../ui/ModalPortal";

/**
 * Hides profit / supplier due behind the PIN when the owner turned that on
 * (spec 15). Tap "দেখুন" and enter the PIN; it hides again on next visit.
 */
export function SensitiveValue({
  children,
  mask = "••••",
}: {
  children: ReactNode;
  mask?: string;
}) {
  const guarded = isPinEnabled() && getHideSensitive();
  const [revealed, setRevealed] = useState(false);
  const [asking, setAsking] = useState(false);
  useEscape(asking, () => setAsking(false));
  if (!guarded || revealed) return <>{children}</>;
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          setAsking(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") setAsking(true);
        }}
        className="cursor-pointer underline decoration-dotted"
        aria-label="দেখতে পিন দিন"
      >
        {mask}
      </span>
      {asking ? (
        <ModalPortal>
        <div className="fixed inset-0 z-[70] touch-pan-y overflow-auto overscroll-contain bg-paper [-webkit-overflow-scrolling:touch]">
          <LockScreen
            onUnlock={() => {
              setAsking(false);
              setRevealed(true);
            }}
          />
          <button
            type="button"
            onClick={() => setAsking(false)}
            className="fixed top-3 right-3 min-h-12 rounded-xl border border-line bg-card px-4 font-semibold"
          >
            বাতিল
          </button>
        </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
