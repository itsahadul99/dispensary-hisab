import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Renders a modal at the top level of <body>, outside whatever stacking
 * context opened it.
 *
 * Why this matters: the create-shop modal lives inside the sticky header
 * (z-30, its own stacking context), so its z-40 backdrop still painted
 * UNDER the bottom navigation (also z-30, but later in the DOM). On the
 * owner's phone the modal's footer buttons sat hidden behind the nav bar
 * and no amount of scrolling could reveal them. Portalling to <body>
 * makes the modal's own z-index compete directly with the nav's.
 *
 * Background scroll lock: while any modal is open the page behind it must
 * not scroll, but the modal's own body must keep touch-scrolling. We lock
 * with overflow:hidden on <html>/<body> only — never position:fixed on
 * body (that jumps the scroll position on iOS and can freeze the modal's
 * internal scroller) and never touchmove preventDefault (that kills the
 * modal's internal touch scroll too). The modal body opts back in with
 * touch-pan-y + overflow-y-auto (see modalBodyCls). Refcounted so a
 * confirm dialog opened over another modal doesn't unlock early.
 */
let lockCount = 0;
let prevHtmlOverflow = "";
let prevBodyOverflow = "";

function lockBackgroundScroll() {
  if (lockCount === 0) {
    prevHtmlOverflow = document.documentElement.style.overflow;
    prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

function unlockBackgroundScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.documentElement.style.overflow = prevHtmlOverflow;
    document.body.style.overflow = prevBodyOverflow;
  }
}

export function ModalPortal({ children }: { children: ReactNode }) {
  useEffect(() => {
    lockBackgroundScroll();
    return unlockBackgroundScroll;
  }, []);
  return createPortal(children, document.body);
}
