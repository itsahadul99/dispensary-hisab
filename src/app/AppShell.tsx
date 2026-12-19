import { dateLocale, getLang, saveLang, type Lang } from "../i18n";
import { useEffect, useState, type ReactNode } from "react";
import { Ellipsis, X } from "lucide-react";
import { AppNotices } from "../components/AppNotices";
import { ShopSwitcher } from "../components/ShopSwitcher";
import { syncActiveShopNames } from "../platform/shopRegistry";
import { getMetaValue } from "../db/eventService";
import { useLiveData } from "../db/useLiveData";
import { OfflineSyncBadge } from "../components/StatusBadge";
import { confirmLeave, hasUnsavedWork } from "./dirtyGuard";
import type { AppScreen } from "../domain/types";
import { PRIMARY_NAV, SECONDARY_NAV, isMoreScreen } from "./nav";
import { ModalPortal } from "../ui/ModalPortal";
import { useEscape } from "../ui/useEscape";
import {
  modalBackdropCls,
  modalBodyCls,
  modalPanelCls,
} from "../ui/classes";
import {
  FOCUS_SEARCH_EVENT,
  SALE_DONE_EVENT,
  isEditableTarget,
  shortcutForKey,
} from "./shortcuts";

interface AppShellProps {
  activeScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  children: ReactNode;
}

export function AppShell({
  activeScreen,
  onNavigate,
  children,
}: AppShellProps) {
  const { data: names } = useLiveData(async () => ({
    shop: ((await getMetaValue("shopName")) ?? "").trim(),
    owner: ((await getMetaValue("ownerName")) ?? "").trim(),
    device: ((await getMetaValue("deviceName")) ?? "").trim(),
  }));
  // Keep the shop-switcher label in step with Settings/onboarding names.
  useEffect(() => {
    if (names?.shop) syncActiveShopNames(names.shop, names.owner);
  }, [names]);
  const shopName = names?.shop ?? "";
  const appTitle = shopName || "ডিসপেনসারি হিসাব";

  useEffect(() => {
    document.title = shopName
      ? `${shopName} — ডিসপেনসারি হিসাব`
      : "ডিসপেনসারি হিসাব — স্থানীয় ওষুধের দোকান";
  }, [shopName]);

  const [moreOpen, setMoreOpen] = useState(false);
  useEscape(moreOpen, () => setMoreOpen(false));

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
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
      if (action.type === "navigate") {
        if (action.screen === activeScreen && action.screen === "home") return;
        event.preventDefault();
        onNavigate(action.screen);
      } else if (action.type === "focus-search") {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(FOCUS_SEARCH_EVENT));
        document
          .querySelector<HTMLInputElement>("[data-search-input]")
          ?.focus();
      } else if (action.type === "sale-done") {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(SALE_DONE_EVENT));
      } else if (action.type === "blur-field") {
        (event.target as HTMLElement | null)?.blur?.();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeScreen, onNavigate]);

  const todayFormatted = new Intl.DateTimeFormat(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  // Language switch reloads the page; never drop an open bill for it.
  async function switchLang(next: Lang): Promise<boolean> {
    if (next === getLang()) return true;
    if (!(await confirmLeave())) return false;
    saveLang(next);
    window.location.reload();
    return true;
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-card">
        {/* Small phones: two rows (title + sync, then shop/language controls)
            so nothing crowds or truncates the shop name at ~360px.
            sm and up: the original single row. */}
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2.5 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-3">
          <button
            type="button"
            onClick={() => onNavigate("home")}
            className="order-1 flex min-h-12 min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-lg font-bold text-white">
              Rx
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-ink sm:text-lg">
                {appTitle}
              </h1>
              <p className="hidden truncate text-base text-ink2 sm:block">
                {todayFormatted}
                {names?.owner ? ` • মালিক: ${names.owner}` : ""}
                {names?.device ? ` • ${names.device}` : ""}
              </p>
              {names?.owner ? (
                <p className="truncate text-base text-ink2 sm:hidden">
                  মালিক: {names.owner}
                </p>
              ) : null}
            </div>
          </button>

          <div className="order-3 flex w-full min-w-0 items-center gap-1.5 sm:order-2 sm:w-auto sm:shrink-0 sm:gap-2">
            <ShopSwitcher onNeedPin={() => onNavigate("settings")} />
            {/* data-no-i18n: language names always stay in their own language */}
            <button
              type="button"
              data-no-i18n
              aria-label="Language / ভাষা"
              onClick={() =>
                void switchLang(getLang() === "bn" ? "en" : "bn")
              }
              className="min-h-12 w-14 shrink-0 rounded-xl border border-line bg-card px-2 text-base font-bold text-ink sm:hidden"
            >
              {getLang() === "bn" ? "EN" : "বাংলা"}
            </button>
            <select
              data-no-i18n
              aria-label="Language / ভাষা"
              value={getLang()}
              onChange={async (e) => {
                const select = e.target;
                if (!(await switchLang(select.value as Lang))) {
                  select.value = getLang();
                }
              }}
              className="hidden min-h-12 w-28 rounded-xl border border-line bg-card px-2 text-base font-bold text-ink sm:block"
            >
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
          </div>

          <div className="order-2 shrink-0 sm:order-3">
            <OfflineSyncBadge isOnline={isOnline} />
          </div>
        </div>
        <div aria-hidden="true" className="strip-edge bg-accent" />
      </header>

      <div className="mx-auto flex max-w-[1600px] gap-6 px-3 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:pb-8 xl:gap-8 xl:px-8">
        {/* Laptop Sidebar Navigation */}
        <aside
          aria-label="সাইডবার মেনু"
          className="hidden w-64 shrink-0 lg:block xl:w-72"
        >
          <nav className="sticky top-24 space-y-4 rounded-2xl border border-line bg-card p-3 ">
            <div className="space-y-1">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 w-full items-center justify-between rounded-xl border-l-4 px-3.5 text-lg font-semibold transition-colors ${
                      active
                        ? "border-accent bg-accentsoft font-bold text-accentdark"
                        : "border-transparent text-ink2 hover:bg-raised"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.shortcut ? (
                      <kbd
                        className={`rounded px-1.5 py-0.5 text-base ${
                          active
                            ? "bg-card text-accentdark"
                            : "bg-raised text-ink3"
                        }`}
                      >
                        {item.shortcut}
                      </kbd>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-line pt-3">
              <div className="space-y-1">
                {SECONDARY_NAV.map((item) => {
                  const Icon = item.icon;
                  const active = activeScreen === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-12 w-full items-center justify-between rounded-xl border-l-4 px-3.5 text-lg font-semibold transition-colors ${
                        active
                          ? "border-accent bg-accentsoft font-bold text-accentdark"
                          : "border-transparent text-ink2 hover:bg-raised"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-6 w-6" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.shortcut ? (
                        <kbd
                          className={`rounded px-1.5 py-0.5 text-base ${
                            active
                              ? "bg-card text-accentdark"
                              : "bg-raised text-ink3"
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

            <div className="rounded-xl bg-raised p-3 text-base text-ink2">
              <p className="font-bold text-ink2">কিবোর্ড শর্টকাট</p>
              <p className="mt-1">
                F2 বিক্রি • F3 স্টক • F4 কেনা • F5 হিসাব • Esc হোম
              </p>
              <p className="mt-1">
                Ctrl+K সার্চ • Ctrl+Enter বিক্রি শেষ • Ctrl+1–8 স্ক্রিন
              </p>
            </div>
          </nav>
        </aside>

        {/* Main Screen Content */}
        <main className="min-w-0 flex-1 space-y-4">
          <AppNotices hasUnsavedWork={hasUnsavedWork} />
          {children}
        </main>
      </div>

      {/* Android-first Bottom Navigation Bar */}
      <nav
        aria-label="নিচের মেনু"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-6">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-[15px] font-semibold transition-colors ${
                  active ? "text-accentdark" : "text-ink2 hover:text-ink"
                }`}
              >
                <span
                  className={`rounded-lg px-3 py-1 ${
                    active ? "bg-accentsoft text-accentdark" : ""
                  }`}
                >
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-current={isMoreScreen(activeScreen) ? "page" : undefined}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 py-2 text-[15px] font-semibold transition-colors ${
              isMoreScreen(activeScreen) || moreOpen
                ? "text-accentdark"
                : "text-ink2 hover:text-ink"
            }`}
          >
            <span
              className={`rounded-lg px-3 py-1 ${
                isMoreScreen(activeScreen) || moreOpen
                  ? "bg-accentsoft text-accentdark"
                  : ""
              }`}
            >
              <Ellipsis className="h-6 w-6" aria-hidden="true" />
            </span>
            <span>আরো</span>
          </button>
        </div>
      </nav>

      {moreOpen ? (
        <ModalPortal>
          <div className={modalBackdropCls} onClick={() => setMoreOpen(false)}>
            <section
              role="dialog"
              aria-modal="true"
              aria-label="আরো"
              onClick={(e) => e.stopPropagation()}
              className={`${modalPanelCls} max-w-sm`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-ink">আরো</h2>
                <button
                  type="button"
                  aria-label="বন্ধ করুন"
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-ink"
                >
                  <X className="h-6 w-6" aria-hidden="true" />
                </button>
              </div>
              <div className={modalBodyCls}>
                <div className="space-y-2">
                  {SECONDARY_NAV.map((item) => {
                    const Icon = item.icon;
                    const active = activeScreen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={active ? "page" : undefined}
                        onClick={() => {
                          setMoreOpen(false);
                          onNavigate(item.id);
                        }}
                        className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-4 text-lg font-semibold transition-colors ${
                          active
                            ? "border-accent bg-accentsoft font-bold text-accentdark"
                            : "border-line bg-card text-ink hover:bg-raised"
                        }`}
                      >
                        <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </ModalPortal>
      ) : null}
    </div>
  );
}
