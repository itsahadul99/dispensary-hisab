import { useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { PIN_LENGTH } from "../domain/pinLock";

/** Big-button numeric pad. Calls onComplete once PIN_LENGTH digits typed. */
export function PinPad({
  onComplete,
  disabled,
  resetKey,
}: {
  onComplete: (pin: string) => void;
  disabled?: boolean;
  /** Change this value to clear the entered digits (e.g. after a wrong PIN). */
  resetKey?: number;
}) {
  const [digits, setDigits] = useState("");
  const doneRef = useRef(onComplete);
  doneRef.current = onComplete;

  useEffect(() => setDigits(""), [resetKey]);

  function press(d: string) {
    if (disabled) return;
    setDigits((current) => {
      if (current.length >= PIN_LENGTH) return current;
      const next = current + d;
      if (next.length === PIN_LENGTH) {
        window.setTimeout(() => doneRef.current(next), 0);
      }
      return next;
    });
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === "Backspace") setDigits((c) => c.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  return (
    <div className="mx-auto w-full max-w-xs">
      <div
        className="mb-5 flex justify-center gap-4"
        aria-label={`${digits.length} ঘর দেওয়া হয়েছে`}
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={`h-5 w-5 rounded-full border-2 border-accent ${
              i < digits.length ? "bg-accent" : "bg-card"
            }`}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => press(d)}
            className="min-h-16 rounded-2xl border border-line bg-card text-2xl font-bold text-ink active:scale-95 disabled:opacity-40"
          >
            {d}
          </button>
        ))}
        <span />
        <button
          type="button"
          disabled={disabled}
          onClick={() => press("0")}
          className="min-h-16 rounded-2xl border border-line bg-card text-2xl font-bold text-ink active:scale-95 disabled:opacity-40"
        >
          0
        </button>
        <button
          type="button"
          aria-label="মুছুন"
          disabled={disabled}
          onClick={() => setDigits((c) => c.slice(0, -1))}
          className="flex min-h-16 items-center justify-center rounded-2xl border border-line bg-raised text-ink2 active:scale-95 disabled:opacity-40"
        >
          <Delete className="h-7 w-7" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
