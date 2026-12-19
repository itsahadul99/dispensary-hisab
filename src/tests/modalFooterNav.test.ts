import { describe, expect, it } from "vitest";
import {
  modalBackdropCls,
  modalBodyCls,
  modalFooterCls,
  modalPanelCls,
} from "../ui/classes";

/**
 * Regression guard for the 2026-12-19 phone screenshot: the create-shop
 * modal's footer buttons were hidden behind the bottom navigation.
 * Root cause was stacking context (modal inside the sticky header), fixed
 * by rendering modals through ModalPortal at body level; these assertions
 * pin the other half of the contract — z-order above the nav (z-30) and
 * below toasts (z-[80]), plus touch scrolling inside the modal body while
 * the background is locked.
 */
describe("modal shell vs bottom nav", () => {
  it("backdrop sits above header/bottom-nav z-30", () => {
    expect(modalBackdropCls).toContain("z-[70]");
    expect(modalBackdropCls).toContain("fixed inset-0");
  });

  it("backdrop drag cannot scroll the page behind", () => {
    expect(modalBackdropCls).toContain("touch-none");
    expect(modalBackdropCls).toContain("overscroll-contain");
  });

  it("panel is capped at the dynamic viewport height", () => {
    expect(modalPanelCls).toContain(
      "max-h-[calc(100dvh-1.5rem-env(safe-area-inset-bottom))]",
    );
    expect(modalPanelCls).toContain("min-h-0");
  });

  it("every modal is centered, never a bottom sheet", () => {
    expect(modalBackdropCls).toContain("items-center");
    expect(modalBackdropCls).toContain("justify-center");
    expect(modalBackdropCls).not.toContain("items-end");
  });

  it("modal body leaves room so focus outlines are not clipped", () => {
    expect(modalBodyCls).toContain("p-1.5");
    expect(modalBodyCls).toContain("-m-1.5");
  });

  it("modal body touch-scrolls on iOS/Android while background is locked", () => {
    expect(modalBodyCls).toContain("overflow-y-auto");
    expect(modalBodyCls).toContain("touch-pan-y");
    expect(modalBodyCls).toContain("overscroll-contain");
    expect(modalBodyCls).toContain("min-h-0");
  });

  it("footer stays pinned outside the scrolling body", () => {
    expect(modalFooterCls).toContain("shrink-0");
  });
});
