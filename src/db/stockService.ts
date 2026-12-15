import { isBatchExpired, isValidExpiryYearMonth } from '../domain/expiry';
import {
  buildBatchHealthEntries,
  type BatchHealthEntry,
} from '../domain/stockHealth';
import type { Batch } from '../domain/types';
import { db, getDeviceId, newId, type DispensaryDb } from './database';

export async function listBatchHealthEntries(
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<BatchHealthEntry[]> {
  const [products, batches, suppliers] = await Promise.all([
    database.products.toArray(),
    database.batches.toArray(),
    database.suppliers.toArray(),
  ]);
  return buildBatchHealthEntries(
    products,
    batches,
    new Map(suppliers.map((s) => [s.id, s.name])),
    asOfDate,
  );
}

async function recordMovement(
  database: DispensaryDb,
  batch: Batch,
  movementType: string,
  quantityChange: number,
  looseChange: number,
  reason: string,
  nowIso: string,
  deviceId: string,
) {
  await database.stockMovements.add({
    id: newId('movement'),
    productId: batch.productId,
    batchId: batch.id,
    movementType,
    quantityChangeBaseUnits: quantityChange,
    looseQuantityChange: looseChange,
    referenceType: 'stock_health',
    referenceId: batch.id,
    reason,
    deviceId,
    createdAt: nowIso,
  });
}

/**
 * Moves an expired batch out of sellable stock (Section 8.3). Quantity stays
 * on the batch (stock does not disappear) with an expired_quarantine
 * movement; FEFO sale allocation only uses active batches. Idempotent.
 */
export async function quarantineExpiredBatch(
  batchId: string,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<Batch> {
  const deviceId = await getDeviceId(database);
  return database.transaction('rw', database.batches, database.stockMovements, async () => {
    const batch = await database.batches.get(batchId);
    if (!batch) throw new Error('ব্যাচ পাওয়া যায়নি');
    if (batch.status === 'quarantined') return batch;
    if (!batch.expiryYearMonth || !isBatchExpired(batch.expiryYearMonth, asOfDate)) {
      throw new Error('এই ব্যাচের মেয়াদ এখনো শেষ হয়নি');
    }
    const nowIso = asOfDate.toISOString();
    const updated: Batch = { ...batch, status: 'quarantined', updatedAt: nowIso };
    await database.batches.put(updated);
    await recordMovement(database, batch, 'expired_quarantine', 0, 0, 'মেয়াদ শেষ', nowIso, deviceId);
    return updated;
  });
}

/**
 * Records destroyed expired stock (Section 8.3): quantity goes to zero with
 * an expired_destroyed movement; history is kept on the batch + ledger.
 */
export async function destroyQuarantinedBatch(
  batchId: string,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<Batch> {
  const deviceId = await getDeviceId(database);
  return database.transaction('rw', database.batches, database.stockMovements, async () => {
    const batch = await database.batches.get(batchId);
    if (!batch) throw new Error('ব্যাচ পাওয়া যায়নি');
    if (batch.quantityBaseUnits <= 0) return batch;
    if (batch.status !== 'quarantined' && batch.status !== 'expired') {
      throw new Error('আগে কোয়ারেন্টিনে পাঠান');
    }
    const nowIso = asOfDate.toISOString();
    const updated: Batch = {
      ...batch,
      quantityBaseUnits: 0,
      looseQuantityBaseUnits: 0,
      totalCostRemainingPaisa: 0,
      status: 'finished',
      updatedAt: nowIso,
    };
    await database.batches.put(updated);
    await recordMovement(
      database, batch, 'expired_destroyed',
      -batch.quantityBaseUnits, -batch.looseQuantityBaseUnits,
      'মেয়াদ শেষ — নষ্ট করা হয়েছে', nowIso, deviceId,
    );
    return updated;
  });
}

/**
 * Fixes unknown-expiry quarantined stock once the owner reads the strip:
 * a valid future expiry month returns it to sellable stock; a past month
 * keeps it quarantined as expired. Expiry is never invented.
 */
export async function fixUnknownExpiry(
  batchId: string,
  expiryYearMonth: string,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<Batch> {
  if (!isValidExpiryYearMonth(expiryYearMonth)) {
    throw new Error('মেয়াদ YYYY-MM আকারে দিন');
  }
  const deviceId = await getDeviceId(database);
  return database.transaction('rw', database.batches, database.stockMovements, async () => {
    const batch = await database.batches.get(batchId);
    if (!batch) throw new Error('ব্যাচ পাওয়া যায়নি');
    const nowIso = asOfDate.toISOString();
    const expired = isBatchExpired(expiryYearMonth, asOfDate);
    const updated: Batch = {
      ...batch,
      expiryYearMonth,
      status: expired ? 'quarantined' : 'active',
      updatedAt: nowIso,
    };
    await database.batches.put(updated);
    await recordMovement(
      database, batch,
      expired ? 'expired_quarantine' : 'count_adjustment',
      0, 0,
      expired ? 'মেয়াদ শেষ' : 'মেয়াদ ঠিক করা হয়েছে',
      nowIso, deviceId,
    );
    return updated;
  });
}
