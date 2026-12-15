import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Boxes,
  Calculator,
  Home,
  PackagePlus,
  Settings,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { OfflineSyncBadge } from '../components/StatusBadge';
import type { AppScreen } from '../domain/types';
import {
  FOCUS_SEARCH_EVENT,
  SALE_DONE_EVENT,
  isEditableTarget,
  shortcutForKey,
} from './shortcuts';

interface AppShellProps {
  activeScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  children: ReactNode;
}

interface NavItem {
  id: AppScreen;
  label: string;
  shortcut?: string;
  icon: typeof Home;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'home', label: 'হোম', icon: Home },
  { id: 'sale', label: 'বিক্রি', shortcut: 'F2', icon: ShoppingBag },
  { id: 'stock', label: 'স্টক', shortcut: 'F3', icon: Boxes },
  { id: 'purchase', label: 'কেনা', shortcut: 'F4', icon: PackagePlus },
  { id: 'cash', label: 'হিসাব', shortcut: 'F5', icon: Calculator },
];

const SECONDARY_NAV: NavItem[] = [
  { id: 'suppliers', label: 'সরবরাহকারী', shortcut: 'F6', icon: Users },
  { id: 'reports', label: 'রিপোর্ট', shortcut: 'F7', icon: BarChart3 },
  { id: 'settings', label: 'সেটিংস', shortcut: 'F8', icon: Settings },
];

export function AppShell({
  activeScreen,
  onNavigate,
  children,
}: AppShellProps) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    // Section 6 laptop shortcuts (see shortcuts.ts). Typing in a field is
    // never intercepted except Ctrl+K / Ctrl+Enter / F-keys.
    const handleKeyDown = (event: KeyboardEvent) => {
      const action = shortcutForKey({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        isEditableTarget: isEditableTarget(event.target),
      });
      if (!action) return;
      if (action.type === 'navigate') {
        if (action.screen === activeScreen && action.screen === 'home') return;
        event.preventDefault();
        onNavigate(action.screen);
      } else if (action.type === 'focus-search') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(FOCUS_SEARCH_EVENT));
        document
          .querySelector<HTMLInputElement>('[data-search-input]')
          ?.focus();
      } else if (action.type === 'sale-done') {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(SALE_DONE_EVENT));
      } else if (action.type === 'blur-field') {
        (event.target as HTMLElement | null)?.blur?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeScreen, onNavigate]);

  const todayFormatted = new Intl.DateTimeFormat('bn-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="min-h-dvh bg-slate-100 text-slate-900">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex min-h-11 items-center gap-2.5 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-lg font-extrabold text-white">
              Rx
            </span>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 sm:text-lg">
                ডিসপেনসারি হিসাব
              </h1>
              <p className="text-xs text-slate-500">{todayFormatted}</p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <OfflineSyncBadge isOnline={isOnline} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] gap-6 px-3 pt-4 pb-24 sm:px-6 lg:pb-8 xl:gap-8 xl:px-8">
        {/* Laptop Sidebar Navigation */}
        <aside
          aria-label="সাইডবার মেনু"
          className="hidden w-64 shrink-0 lg:block xl:w-72"
        >
          <nav className="sticky top-20 space-y-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
            <div className="space-y-1">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`flex min-h-12 w-full items-center justify-between rounded-xl px-3.5 text-sm font-bold transition ${
                      active
                        ? 'bg-teal-700 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.shortcut ? (
                      <kbd
                        className={`rounded px-1.5 py-0.5 text-xs ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {item.shortcut}
                      </kbd>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="space-y-1">
                {SECONDARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = activeScreen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className={`flex min-h-12 w-full items-center justify-between rounded-xl px-3.5 text-sm font-semibold transition ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.shortcut ? (
                        <kbd
                          className={`rounded px-1.5 py-0.5 text-xs ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {item.shortcut}
                        </kbd>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <p className="font-bold text-slate-700">কিবোর্ড শর্টকাট</p>
              <p className="mt-1">F2 বিক্রি • F3 স্টক • F4 কেনা • F5 হিসাব • Esc হোম</p>
              <p className="mt-1">Ctrl+K সার্চ • Ctrl+Enter Done • Ctrl+1–8 স্ক্রিন</p>
            </div>
          </nav>
        </aside>

        {/* Main Screen Content */}
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Android-first Bottom Navigation Bar */}
      <nav
        aria-label="নিচের মেনু"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-5">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-bold transition ${
                  active ? 'text-teal-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span
                  className={`rounded-full px-3 py-1 ${
                    active ? 'bg-teal-50 text-teal-700' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
