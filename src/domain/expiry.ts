import type { ExpirySeverity } from './types';

const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidExpiryYearMonth(value: string): boolean {
  return YEAR_MONTH_RE.test(value.trim());
}

/**
 * Parses YYYY-MM into the last calendar day of that month (UTC date).
 * Section 8.1: "Expiry is month/year only. Treat expiry as end of that month."
 */
export function getExpiryEndDate(expiryYearMonth: string): Date {
  const match = YEAR_MONTH_RE.exec(expiryYearMonth.trim());
  if (!match) {
    throw new Error(`Invalid expiry format (expected YYYY-MM): "${expiryYearMonth}"`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10); // 1..12
  // Day 0 of next month is the last day of `month`
  return new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
}

function toUtcDayStart(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Returns whole calendar days remaining until the end of the expiry month.
 * Negative means already expired before `asOfDate`.
 */
export function getDaysUntilExpiry(
  expiryYearMonth: string,
  asOfDate: Date = new Date(),
): number {
  const endDate = getExpiryEndDate(expiryYearMonth);
  const diffMs = toUtcDayStart(endDate) - toUtcDayStart(asOfDate);
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function isBatchExpired(
  expiryYearMonth: string,
  asOfDate: Date = new Date(),
): boolean {
  // Unknown expiry ('') is quarantined stock: never sellable, and it must
  // never throw during render — a quarantined opening-stock batch crashed
  // the whole Sale screen via productExpiredBadge (2026-12-19 black-box).
  if (!isValidExpiryYearMonth(expiryYearMonth)) return true;
  return getDaysUntilExpiry(expiryYearMonth, asOfDate) < 0;
}

export interface ExpiryEvaluation {
  severity: ExpirySeverity;
  daysRemaining: number;
  labelBangla: string;
  isSellable: boolean;
}

/**
 * Classifies batch expiry severity per Section 8.3:
 * - < 0 days: expired (red, sale blocked)
 * - 0..30 days: critical_30 (red warning)
 * - 31..90 days: warning_90 (yellow warning)
 * - > 90 days: safe (green)
 */
export function evaluateExpiry(
  expiryYearMonth: string,
  asOfDate: Date = new Date(),
): ExpiryEvaluation {
  const daysRemaining = getDaysUntilExpiry(expiryYearMonth, asOfDate);

  if (daysRemaining < 0) {
    return {
      severity: 'expired',
      daysRemaining,
      labelBangla: 'মেয়াদ শেষ',
      isSellable: false,
    };
  }
  if (daysRemaining <= 30) {
    return {
      severity: 'critical_30',
      daysRemaining,
      labelBangla: 'মেয়াদ শেষ হবে',
      isSellable: true,
    };
  }
  if (daysRemaining <= 90) {
    return {
      severity: 'warning_90',
      daysRemaining,
      labelBangla: 'মেয়াদ কাছে',
      isSellable: true,
    };
  }

  return {
    severity: 'safe',
    daysRemaining,
    labelBangla: 'নিরাপদ',
    isSellable: true,
  };
}

/**
 * Sale-search badge state for one product: 'expired_only' when every batch
 * with stock is expired (sale will block), 'has_expired' when some stock is
 * expired but sellable stock remains, otherwise null.
 */
export function productExpiredBadge(
  batches: readonly {
    expiryYearMonth: string;
    quantityBaseUnits: number;
    status: string;
  }[],
  asOfDate: Date = new Date(),
): 'expired_only' | 'has_expired' | null {
  const stocked = batches.filter(
    (b) =>
      b.quantityBaseUnits > 0 &&
      b.status !== 'finished' &&
      b.status !== 'returned' &&
      // Unknown-expiry (quarantined) stock is not "expired" — it gets its
      // own fix-up flow in Stock, and must not crash or mislabel Sale.
      isValidExpiryYearMonth(b.expiryYearMonth),
  );
  if (stocked.length === 0) return null;
  const expired = stocked.filter(
    (b) => b.status === 'expired' || isBatchExpired(b.expiryYearMonth, asOfDate),
  );
  if (expired.length === 0) return null;
  return expired.length === stocked.length ? 'expired_only' : 'has_expired';
}
