/** Shared class recipes so every screen has the same look and touch sizes. */
export const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg text-ink placeholder:text-ink3 focus:border-accent";

export const selectCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-3 text-lg font-semibold text-ink focus:border-accent";

export const cardCls = "rounded-2xl border border-line bg-card p-4";

/**
 * Modal shell for small phones (~360x640, keyboard open included):
 * the backdrop never scrolls the page behind it, the panel is capped at
 * the dynamic viewport height, the body scrolls inside, and the footer
 * buttons stay pinned and reachable.
 */
export const modalBackdropCls =
  "fixed inset-0 z-40 flex items-end justify-center overflow-hidden overscroll-contain bg-black/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center";

export const modalPanelCls =
  "flex max-h-[calc(100dvh-1.5rem)] w-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-xl";

export const modalBodyCls =
  "min-h-0 space-y-4 overflow-y-auto overscroll-contain";

export const modalFooterCls = "flex shrink-0 flex-wrap gap-2";
