import { isBatchExpired } from './expiry';
import type { Batch } from './types';

/**
 * Filters batches that are eligible for sale:
 * - status must be 'active'
 * - quantityBaseUnits > 0
 * - expiryYearMonth must not be expired as of `asOfDate`
 */
export function getSellableBatches(
  batches: readonly Batch[],
  asOfDate: Date = new Date(),
): Batch[] {
  return batches.filter(
    (b) =>
      b.status === 'active' &&
      b.quantityBaseUnits > 0 &&
      !isBatchExpired(b.expiryYearMonth, asOfDate),
  );
}

/**
 * Sorts batches in FEFO (First Expiry, First Out) order per Section 8.2:
 * 1. Expired batches excluded (call getSellableBatches or filter first)
 * 2. Earliest expiry month first (YYYY-MM lexicographical order)
 * 3. Inside same expiry month, batch with loose pieces first
 * 4. Older purchase/created date first (tie-break by id)
 */
export function sortBatchesFefo(
  batches: readonly Batch[],
  asOfDate: Date = new Date(),
): Batch[] {
  const sellable = getSellableBatches(batches, asOfDate);

  return [...sellable].sort((a, b) => {
    const expiryCmp = a.expiryYearMonth.localeCompare(b.expiryYearMonth);
    if (expiryCmp !== 0) {
      return expiryCmp;
    }

    const aHasLoose = a.looseQuantityBaseUnits > 0 ? 0 : 1;
    const bHasLoose = b.looseQuantityBaseUnits > 0 ? 0 : 1;
    if (aHasLoose !== bHasLoose) {
      return aHasLoose - bHasLoose;
    }

    const createdCmp = a.createdAt.localeCompare(b.createdAt);
    if (createdCmp !== 0) {
      return createdCmp;
    }

    return a.id.localeCompare(b.id);
  });
}
