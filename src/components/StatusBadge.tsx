import type { ReactNode } from "react";
import { Wifi, WifiOff } from "lucide-react";
import type { ExpirySeverity } from "../domain/types";

export function OfflineSyncBadge({ isOnline }: { isOnline: boolean }) {
  if (isOnline) {
    return (
      <span
        title="সব সেভ আছে"
        className="inline-flex min-h-12 min-w-11 items-center justify-center gap-1.5 rounded-xl bg-accentsoft px-2.5 sm:px-3 text-base font-semibold text-accentdark sm:min-h-0 sm:rounded-lg sm:py-1.5"
      >
        <Wifi className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">সব সেভ আছে</span>
      </span>
    );
  }

  return (
    <span
      title="অফলাইন — হিসাব এই ডিভাইসে সেভ হচ্ছে"
      className="inline-flex min-h-12 min-w-11 items-center justify-center gap-1.5 rounded-xl bg-warnbg px-2.5 sm:px-3 text-base font-semibold text-warnink sm:min-h-0 sm:rounded-lg sm:py-1.5"
    >
      <WifiOff className="h-5 w-5" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">অফলাইন — হিসাব এই ডিভাইসে সেভ হচ্ছে</span>
    </span>
  );
}

const EXPIRY_STYLES: Record<ExpirySeverity, { badge: string; label: string }> =
  {
    safe: {
      badge: "bg-accentsoft text-accentdark",
      label: "নিরাপদ",
    },
    warning_90: {
      badge: "bg-warnbg text-warnink",
      label: "মেয়াদ কাছে",
    },
    critical_30: {
      badge: "bg-dangerbg text-dangerink",
      label: "মেয়াদ শেষ হবে",
    },
    expired: {
      badge: "bg-dangerbg text-dangerink",
      label: "মেয়াদ শেষ",
    },
  };

export function ExpiryBadge({
  severity,
  expiryYearMonth,
}: {
  severity: ExpirySeverity;
  expiryYearMonth?: string;
}) {
  const style = EXPIRY_STYLES[severity];
  return (
    <span
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-1 text-base font-semibold ${style.badge}`}
    >
      <span>{style.label}</span>
      {expiryYearMonth ? (
        <span className="tabular-nums opacity-85">({expiryYearMonth})</span>
      ) : null}
    </span>
  );
}

export function PhaseBanner({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 text-base text-ink">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-ink2">{description}</p>
    </div>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  onBack,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  rightSlot?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-14 items-center gap-1.5 rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold text-ink transition-colors hover:bg-raised active:scale-[0.99]"
          >
            <span>←</span>
            <span>পিছনে</span>
            <kbd className="ml-1 hidden rounded bg-raised px-1.5 py-0.5 text-[13px] font-medium text-ink3 lg:inline">
              Esc
            </kbd>
          </button>
        ) : null}
        <div className="min-w-0 break-words">
          <h2 className="text-2xl font-bold text-ink sm:text-3xl">{title}</h2>
          {subtitle ? <p className="text-base text-ink2">{subtitle}</p> : null}
        </div>
      </div>
      {rightSlot}
    </div>
  );
}
