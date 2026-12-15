import type { ReactNode } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import type { ExpirySeverity } from '../domain/types';

export function OfflineSyncBadge({ isOnline }: { isOnline: boolean }) {
  if (isOnline) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
        সব সেভ আছে
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      ইন্টারনেট পেলে সেভ হবে
    </span>
  );
}

const EXPIRY_STYLES: Record<ExpirySeverity, { badge: string; label: string }> = {
  safe: {
    badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    label: 'নিরাপদ',
  },
  warning_90: {
    badge: 'bg-amber-50 text-amber-900 ring-amber-300',
    label: 'মেয়াদ কাছে',
  },
  critical_30: {
    badge: 'bg-rose-50 text-rose-800 ring-rose-300',
    label: 'মেয়াদ শেষ হবে',
  },
  expired: {
    badge: 'bg-red-100 text-red-900 ring-red-400',
    label: 'মেয়াদ শেষ',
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
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${style.badge}`}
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
    <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-950">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-teal-800">{description}</p>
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
      <div className="flex items-center gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-base font-semibold text-slate-800 shadow-xs transition hover:bg-slate-100 active:scale-[0.99]"
          >
            <span>←</span>
            <span>পিছনে</span>
            <kbd className="ml-1 hidden rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-500 lg:inline">
              Esc
            </kbd>
          </button>
        ) : null}
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">
            {title}
          </h2>
          {subtitle ? (
            <p className="text-sm text-slate-600">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {rightSlot}
    </div>
  );
}
