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
 *
 * Z-order contract (must hold at body level — render via ModalPortal so
 * no ancestor stacking context, e.g. the sticky header, can trap it):
 *   sticky sale/purchase bar z-20 < header/bottom-nav z-30
 *   < modal backdrop z-[70] < toast z-[80].
 * The create-shop modal used to render inside the header's stacking
 * context, so the bottom nav painted over its footer buttons.
 *
 * Touch scrolling: the backdrop is touch-none so a drag starting on the
 * backdrop/header/footer can't scroll the page behind; the body opts
 * back in with touch-pan-y so it scrolls with a finger on iOS/Android
 * while the background stays locked (see ModalPortal).
 */
export const modalBackdropCls =
  "fixed inset-0 z-[70] flex touch-none items-end justify-center overflow-hidden overscroll-contain bg-black/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center";

export const modalPanelCls =
  "flex max-h-[calc(100dvh-1.5rem)] min-h-0 w-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-xl";

export const modalBodyCls =
  "min-h-0 touch-pan-y space-y-4 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]";

export const modalFooterCls =
  "relative z-10 flex shrink-0 flex-wrap gap-2 bg-card";
