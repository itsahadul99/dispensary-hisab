import type { AppScreen } from "../domain/types";

export const APP_SCREENS: readonly AppScreen[] = [
  "home",
  "sale",
  "stock",
  "purchase",
  "cash",
  "suppliers",
  "reports",
  "settings",
] as const;

/**
 * Hash routing (e.g. `#/sale`) so refresh / reopen restores the same screen
 * on static hosting and inside an Android WebView, with no server rewrites.
 * The URL is the source of truth; React state only mirrors it.
 *
 * A detail param may ride along (`#/stock?filter=near_expiry`,
 * `#/reports?detail=sales`) so tapping a count on Home/Reports lands on
 * that exact list, and refresh keeps it.
 */
export function screenToHash(screen: AppScreen, detail?: string): string {
  return detail ? `#/${screen}?detail=${encodeURIComponent(detail)}` : `#/${screen}`;
}

function hashParts(hash: string): { screen: string; detail: string | null } {
  const cleaned = hash.trim().replace(/^#\/?/, "");
  const [path, query] = cleaned.split("?", 2);
  const screen = (path ?? "").replace(/\/+$/, "").toLowerCase();
  let detail: string | null = null;
  if (query) {
    const params = new URLSearchParams(query);
    detail = params.get("detail") ?? params.get("filter");
  }
  return { screen, detail };
}

export function parseHashToScreen(hash: string): AppScreen {
  const { screen } = hashParts(hash);
  return (APP_SCREENS as readonly string[]).includes(screen)
    ? (screen as AppScreen)
    : "home";
}

/** Detail/filter param from the hash, e.g. "near_expiry" or "sales". */
export function parseHashDetail(hash: string): string | null {
  return hashParts(hash).detail;
}

export function isValidScreenHash(hash: string): boolean {
  const { screen } = hashParts(hash);
  return (APP_SCREENS as readonly string[]).includes(screen);
}
