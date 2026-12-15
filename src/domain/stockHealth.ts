import { evaluateExpiry, isValidExpiryYearMonth } from './expiry';
import type { Batch, ExpirySeverity, Product } from './types';
import { formatStockDisplay } from './units';

export type BatchHealthClass =
  | 'expired'
  | 'critical_30'
  | 'warning_90'
  | 'safe'
  | 'unknown_expiry';

export interface BatchHealthEntry {
  product: Product;
  batch: Batch;
  supplierName: string | null;
  healthClass: BatchHealthClass;
  /** Null when expiry month is unknown. */
  daysRemaining: number | null;
  stockLabel: string;
  costValuePaisa: number;
  /** Expired but still in sellable (active) stock: needs quarantine action. */
  needsQuarantine: boolean;
  isQuarantined: boolean;
}

export function classifyBatchHealth(
  batch: Pick<Batch, 'expiryYearMonth'>,
  asOfDate: Date = new Date(),
): { healthClass: BatchHealthClass; daysRemaining: number | null } {
  if (!batch.expiryYearMonth || !isValidExpiryYearMonth(batch.expiryYearMonth)) {
    return { healthClass: 'unknown_expiry', daysRemaining: null };
  }
  const evaluation = evaluateExpiry(batch.expiryYearMonth, asOfDate);
  return { healthClass: evaluation.severity, daysRemaining: evaluation.daysRemaining };
}

export function batchCostValuePaisa(
  batch: Pick<Batch, 'quantityBaseUnits' | 'totalCostRemainingPaisa' | 'costPerBaseUnitPaisa'>,
): number {
  if (batch.totalCostRemainingPaisa != null) return batch.totalCostRemainingPaisa;
  return (batch.costPerBaseUnitPaisa ?? 0) * batch.quantityBaseUnits;
}

/**
 * Batch-level expiry/quarantine view (Section 8.3). Expired stock never
 * disappears: it stays listed with quantity + cost value until quarantined,
 * returned, or destroyed with a movement record.
 */
export function buildBatchHealthEntries(
  products: readonly Product[],
  batches: readonly Batch[],
  supplierNameById: ReadonlyMap<string, string> = new Map(),
  asOfDate: Date = new Date(),
): BatchHealthEntry[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const entries: BatchHealthEntry[] = [];
  for (const batch of batches) {
    if (batch.quantityBaseUnits <= 0) continue;
    if (batch.status === 'returned' || batch.status === 'finished') continue;
    const product = productById.get(batch.productId);
    if (!product) continue;
    const { healthClass, daysRemaining } = classifyBatchHealth(batch, asOfDate);
    entries.push({
      product,
      batch,
      supplierName: batch.supplierId ? supplierNameById.get(batch.supplierId) ?? null : null,
      healthClass,
      daysRemaining,
      stockLabel: formatStockDisplay(
        batch.quantityBaseUnits,
        Math.min(batch.looseQuantityBaseUnits, batch.quantityBaseUnits),
        product.piecesPerStrip,
        product.baseUnit,
      ).label,
      costValuePaisa: batchCostValuePaisa(batch),
      needsQuarantine: healthClass === 'expired' && batch.status === 'active',
      isQuarantined: batch.status === 'quarantined',
    });
  }
  return entries.sort((a, b) => {
    const da = a.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    const db = b.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    return a.product.brandName.localeCompare(b.product.brandName);
  });
}

export interface ExpiryBuckets {
  within30: BatchHealthEntry[];
  within60: BatchHealthEntry[];
  within90: BatchHealthEntry[];
  expired: BatchHealthEntry[];
  quarantined: BatchHealthEntry[];
  unknownExpiry: BatchHealthEntry[];
  nearExpiryValuePaisa: number;
  expiredValuePaisa: number;
}

/** Near-expiry 30/60/90-day lists with value (acceptance test 35). */
export function bucketExpiryEntries(entries: readonly BatchHealthEntry[]): ExpiryBuckets {
  const sellable = entries.filter((e) => e.batch.status === 'active');
  const within = (days: number) =>
    sellable.filter(
      (e) => e.daysRemaining !== null && e.daysRemaining >= 0 && e.daysRemaining <= days,
    );
  const expired = entries.filter((e) => e.healthClass === 'expired');
  const near = within(90);
  return {
    within30: within(30),
    within60: within(60),
    within90: near,
    expired,
    quarantined: entries.filter((e) => e.isQuarantined),
    unknownExpiry: entries.filter((e) => e.healthClass === 'unknown_expiry'),
    nearExpiryValuePaisa: near.reduce((s, e) => s + e.costValuePaisa, 0),
    expiredValuePaisa: expired.reduce((s, e) => s + e.costValuePaisa, 0),
  };
}

export type QuarantineAction = 'quarantine' | 'destroy' | 'fix_expiry' | 'none';

/** Which owner action a batch needs next; expired stock is never sellable. */
export function quarantineActionFor(entry: BatchHealthEntry): QuarantineAction {
  if (entry.needsQuarantine) return 'quarantine';
  if (entry.isQuarantined && entry.healthClass === 'unknown_expiry') return 'fix_expiry';
  if (entry.isQuarantined && entry.healthClass === 'expired') return 'destroy';
  return 'none';
}

export function severityOfHealthClass(healthClass: BatchHealthClass): ExpirySeverity {
  return healthClass === 'unknown_expiry' ? 'warning_90' : healthClass;
}
