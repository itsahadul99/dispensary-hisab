import { describe, expect, it } from "vitest";
import { PRIMARY_NAV, SECONDARY_NAV, isMoreScreen } from "../app/nav";

/**
 * Owner, 2026-12-19: on small phones Reports/Suppliers/Settings required
 * going back Home first. They now live behind the bottom-nav "আরো" menu;
 * these assertions pin that every screen is reachable from the bottom
 * nav (primary directly, secondary via More) and that More lights up
 * while on one of its screens.
 */
describe("mobile More menu navigation", () => {
  it("bottom nav stays within 6 thumb targets at 360px", () => {
    // 5 primary + 1 More = 6 items, 60px each at 360px wide.
    expect(PRIMARY_NAV.length + 1).toBeLessThanOrEqual(6);
    expect(360 / (PRIMARY_NAV.length + 1)).toBeGreaterThanOrEqual(44);
  });

  it("More menu carries suppliers, reports and settings", () => {
    expect(SECONDARY_NAV.map((i) => i.id)).toEqual([
      "suppliers",
      "reports",
      "settings",
    ]);
  });

  it("no screen is in both primary nav and the More menu", () => {
    const primary = new Set(PRIMARY_NAV.map((i) => i.id));
    for (const item of SECONDARY_NAV) expect(primary.has(item.id)).toBe(false);
  });

  it("More looks active on its screens only", () => {
    expect(isMoreScreen("suppliers")).toBe(true);
    expect(isMoreScreen("reports")).toBe(true);
    expect(isMoreScreen("settings")).toBe(true);
    expect(isMoreScreen("home")).toBe(false);
    expect(isMoreScreen("sale")).toBe(false);
    expect(isMoreScreen("cash")).toBe(false);
  });
});
