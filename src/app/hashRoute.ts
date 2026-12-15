import type { AppScreen } from '../domain/types';

export const APP_SCREENS: readonly AppScreen[] = [
  'home',
  'sale',
  'stock',
  'purchase',
  'cash',
  'suppliers',
  'reports',
  'settings',
] as const;

/**
 * Hash routing (e.g. `#/sale`) so refresh / reopen restores the same screen
 * on static hosting and inside an Android WebView, with no server rewrites.
 * The URL is the source of truth; React state only mirrors it.
 */
export function screenToHash(screen: AppScreen): string {
  return `#/${screen}`;
}

export function parseHashToScreen(hash: string): AppScreen {
  const cleaned = hash.trim().replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  return (APP_SCREENS as readonly string[]).includes(cleaned)
    ? (cleaned as AppScreen)
    : 'home';
}

export function isValidScreenHash(hash: string): boolean {
  const cleaned = hash.trim().replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  return (APP_SCREENS as readonly string[]).includes(cleaned);
}
