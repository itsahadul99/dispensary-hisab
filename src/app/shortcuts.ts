import type { AppScreen } from '../domain/types';

/**
 * Laptop keyboard shortcuts (spec Section 6), as a pure mapping so it can be
 * unit-tested without a DOM.
 *
 * - F2 বিক্রি, F3 স্টক, F4 কেনা (spec), F5 হিসাব, F6 সরবরাহকারী,
 *   F7 রিপোর্ট, F8 সেটিংস, F1 হোম
 * - Ctrl/Cmd + 1..8: same screens in sidebar order
 * - Ctrl/Cmd + K or `/` (when not typing): focus the screen search box
 * - Ctrl/Cmd + Enter: sale Done (sale screen listens for the event)
 * - Esc: back to home; while typing in a field, Esc only leaves the field
 *   so a half-typed search/amount is never thrown away by navigation.
 * Plain typing (letters, digits, Enter) is never intercepted.
 */
export type ShortcutAction =
  | { type: 'navigate'; screen: AppScreen }
  | { type: 'focus-search' }
  | { type: 'sale-done' }
  | { type: 'blur-field' }
  | null;

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** True when focus is in an input/textarea/select/contentEditable. */
  isEditableTarget?: boolean;
}

export const SCREEN_ORDER: readonly AppScreen[] = [
  'home',
  'sale',
  'stock',
  'purchase',
  'cash',
  'suppliers',
  'reports',
  'settings',
] as const;

const F_KEY_SCREENS: Record<string, AppScreen> = {
  F1: 'home',
  F2: 'sale',
  F3: 'stock',
  F4: 'purchase',
  F5: 'cash',
  F6: 'suppliers',
  F7: 'reports',
  F8: 'settings',
};

export function shortcutForKey(event: ShortcutKeyEvent): ShortcutAction {
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const key = event.key;

  if (mod && !event.altKey) {
    if (key === 'Enter') return { type: 'sale-done' };
    if (key.toLowerCase() === 'k') return { type: 'focus-search' };
    if (/^[1-8]$/.test(key)) {
      return { type: 'navigate', screen: SCREEN_ORDER[Number(key) - 1] };
    }
    return null;
  }
  if (event.altKey) return null;

  const fScreen = F_KEY_SCREENS[key];
  if (fScreen) return { type: 'navigate', screen: fScreen };

  if (key === 'Escape') {
    return event.isEditableTarget
      ? { type: 'blur-field' }
      : { type: 'navigate', screen: 'home' };
  }
  if (key === '/' && !event.isEditableTarget) return { type: 'focus-search' };
  return null;
}

/** DOM helper: is this event target a field the user is typing in? */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export const FOCUS_SEARCH_EVENT = 'dispensary:focus-search';
export const SALE_DONE_EVENT = 'dispensary:sale-done';

export const SHORTCUT_HELP: readonly { keys: string; label: string }[] = [
  { keys: 'F2', label: 'বিক্রি' },
  { keys: 'F3', label: 'স্টক' },
  { keys: 'F4', label: 'কেনা' },
  { keys: 'F5', label: 'হিসাব' },
  { keys: 'F6', label: 'সরবরাহকারী' },
  { keys: 'F7', label: 'রিপোর্ট' },
  { keys: 'F8', label: 'সেটিংস' },
  { keys: 'F1 / Esc', label: 'হোম' },
  { keys: 'Ctrl+1–8', label: 'স্ক্রিন বদল' },
  { keys: 'Ctrl+K', label: 'সার্চে যান' },
  { keys: 'Ctrl+Enter', label: 'বিক্রি Done' },
  { keys: 'Ctrl+P', label: 'শেষ রসিদ প্রিন্ট (বিক্রি স্ক্রিনে)' },
];
