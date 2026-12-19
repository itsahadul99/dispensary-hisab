import { useEffect, useRef, useState } from "react";
import { modalBackdropCls, modalBodyCls, modalFooterCls, modalPanelCls } from "./classes";
import { ModalPortal } from "./ModalPortal";

/**
 * In-app confirm dialog. Replaces the browser's confirm() box, which looks
 * foreign, cannot be styled, blocks the page, and (on some Android WebViews)
 * is suppressed. Call `await confirmDialog({...})` from any handler.
 */
export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: red confirm button and the safe choice (cancel) is focused. */
  tone?: "default" | "danger";
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let show: ((p: Pending) => void) | null = null;

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!show) {
      // Host not mounted (tests / very early boot): fall back to the browser.
      resolve(window.confirm(`${options.title}\n${options.message ?? ""}`));
      return;
    }
    show({ ...options, resolve });
  });
}

export function DialogHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    show = (p) => setPending(p);
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    (pending.tone === "danger" ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  function close(ok: boolean) {
    pending?.resolve(ok);
    setPending(null);
  }

  if (!pending) return null;
  return (
    <ModalPortal>
    <div
      className={modalBackdropCls}
      onClick={() => close(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dlg-title"
        onClick={(e) => e.stopPropagation()}
        className={`${modalPanelCls} max-w-md`}
      >
        <div className="flex shrink-0 items-start justify-between gap-2">
          <h2 id="dlg-title" className="text-2xl font-bold text-ink">
            {pending.title}
          </h2>
          <button
            type="button"
            aria-label="বন্ধ করুন"
            onClick={() => close(false)}
            className="grid min-h-12 min-w-12 shrink-0 place-items-center rounded-xl border-2 border-line text-xl font-bold text-ink"
          >
            ×
          </button>
        </div>
        {pending.message ? (
          <div className={modalBodyCls}><p className="whitespace-pre-line text-lg text-ink2">{pending.message}</p></div>
        ) : null}
        <div className={`${modalFooterCls} grid grid-cols-2 gap-3`}>
          <button
            ref={cancelRef}
            type="button"
            onClick={() => close(false)}
            className="min-h-14 rounded-xl border-2 border-line bg-card text-lg font-bold text-ink"
          >
            {pending.cancelLabel ?? "বাতিল"}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => close(true)}
            className={`min-h-14 rounded-xl border-2 text-lg font-bold ${
              pending.tone === "danger"
                ? "border-dangerink bg-dangerink text-white"
                : "border-accentdark bg-accent text-white"
            }`}
          >
            {pending.confirmLabel ?? "হ্যাঁ"}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
