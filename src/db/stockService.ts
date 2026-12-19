import { isBatchExpired, isValidExpiryYearMonth } from "../domain/expiry";
import {
  buildBatchHealthEntries,
  type BatchHealthEntry,
} from "../domain/stockHealth";
import type { Batch } from "../domain/types";
import { db, getDeviceId, newId, type DispensaryDb } from "./database";
import { recordEvent } from "./eventService";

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
    id: newId("movement"),
    productId: batch.productId,
    batchId: batch.id,
    movementType,
    quantityChangeBaseUnits: quantityChange,
    looseQuantityChange: looseChange,
    referenceType: "stock_health",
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
  return database.transaction(
    "rw",
    database.batches,
    database.stockMovements,
    database.events,
    async () => {
      const batch = await database.batches.get(batchId);
      if (!batch) throw new Error("ব্যাচ পাওয়া যায়নি");
      if (batch.status === "quarantined") return batch;
      if (
        !batch.expiryYearMonth ||
        !isBatchExpired(batch.expiryYearMonth, asOfDate)
      ) {
        throw new Error("এই ব্যাচের মেয়াদ এখনো শেষ হয়নি");
      }
      const nowIso = asOfDate.toISOString();
      const updated: Batch = {
        ...batch,
        status: "quarantined",
        updatedAt: nowIso,
      };
      await database.batches.put(updated);
      await recordMovement(
        database,
        batch,
        "expired_quarantine",
        0,
        0,
        "মেয়াদ শেষ",
        nowIso,
        deviceId,
      );
      await recordEvent(database, {
        deviceId,
        type: "batch_quarantined",
        entityType: "batch",
        entityId: batch.id,
        payload: { productId: batch.productId },
      });
      return updated;
    },
  );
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
  return database.transaction(
    "rw",
    database.batches,
    database.stockMovements,
    database.events,
    async () => {
      const batch = await database.batches.get(batchId);
      if (!batch) throw new Error("ব্যাচ পাওয়া যায়নি");
      if (batch.quantityBaseUnits <= 0) return batch;
      if (batch.status !== "quarantined" && batch.status !== "expired") {
        throw new Error("আগে কোয়ারেন্টিনে পাঠান");
      }
      const nowIso = asOfDate.toISOString();
      const updated: Batch = {
        ...batch,
        quantityBaseUnits: 0,
        looseQuantityBaseUnits: 0,
        totalCostRemainingPaisa: 0,
        status: "finished",
        updatedAt: nowIso,
      };
      await database.batches.put(updated);
      await recordMovement(
        database,
        batch,
        "expired_destroyed",
        -batch.quantityBaseUnits,
        -batch.looseQuantityBaseUnits,
        "মেয়াদ শেষ — নষ্ট করা হয়েছে",
        nowIso,
        deviceId,
      );
      await recordEvent(database, {
        deviceId,
        type: "batch_destroyed",
        entityType: "batch",
        entityId: batch.id,
        payload: {
          productId: batch.productId,
          quantityBaseUnits: batch.quantityBaseUnits,
        },
      });
      return updated;
    },
  );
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
    throw new Error("মেয়াদ YYYY-MM আকারে দিন");
  }
  const deviceId = await getDeviceId(database);
  return database.transaction(
    "rw",
    database.batches,
    database.stockMovements,
    database.events,
    async () => {
      const batch = await database.batches.get(batchId);
      if (!batch) throw new Error("ব্যাচ পাওয়া যায়নি");
      const nowIso = asOfDate.toISOString();
      const expired = isBatchExpired(expiryYearMonth, asOfDate);
      const updated: Batch = {
        ...batch,
        expiryYearMonth,
        status: expired ? "quarantined" : "active",
        updatedAt: nowIso,
      };
      await database.batches.put(updated);
      await recordMovement(
        database,
        batch,
        expired ? "expired_quarantine" : "count_adjustment",
        0,
        0,
        expired ? "মেয়াদ শেষ" : "মেয়াদ ঠিক করা হয়েছে",
        nowIso,
        deviceId,
      );
      await recordEvent(database, {
        deviceId,
        type: "expiry_fixed",
        entityType: "batch",
        entityId: batch.id,
        payload: { productId: batch.productId, expiryYearMonth },
      });
      return updated;
    },
  );
}

import {
  planStockEdit,
  type BatchEditInput,
  type ProductEditInput,
  type StockEditPlan,
} from "../domain/stockEdit";

/**
 * Owner correction of a medicine + one of its batches: name/price/threshold
 * and batch quantity/expiry/cost. Quantity change is recorded as a
 * count_adjustment movement with the owner's reason. A price change updates
 * the product default and every batch of that product, so the next sale
 * uses the new price; past sales keep their snapshot. Returns the plan so
 * the UI can ask for confirmation first when needsConfirm is set — call
 * with confirmed=true only after the owner agrees.
 */
export async function editProductAndBatch(
  productId: string,
  productInput: ProductEditInput,
  batchInput: BatchEditInput,
  confirmed: boolean,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<{ plan: StockEditPlan; saved: boolean }> {
  const [product, batch] = await Promise.all([
    database.products.get(productId),
    database.batches.get(batchInput.batchId),
  ]);
  if (!product) throw new Error("ওষুধ পাওয়া যায়নি");
  if (!batch) throw new Error("ব্যাচ পাওয়া যায়নি");
  const result = planStockEdit(product, batch, productInput, batchInput, asOfDate);
  if (!result.ok) throw new Error(result.messageBangla);
  const plan = result.plan;
  if (plan.needsConfirm && !confirmed) return { plan, saved: false };

  const deviceId = await getDeviceId(database);
  const nowIso = asOfDate.toISOString();
  await database.transaction(
    "rw",
    database.products,
    database.batches,
    database.stockMovements,
    database.events,
    async () => {
      await database.products.put(plan.product);
      if (plan.priceChanged) {
        const siblings = await database.batches
          .where("productId")
          .equals(productId)
          .toArray();
        for (const sibling of siblings) {
          if (sibling.id === plan.batch.id) continue;
          await database.batches.put({
            ...sibling,
            mrpPerStripPaisa: plan.product.defaultMrpPerStripPaisa,
            mrpPerBaseUnitPaisa: plan.product.defaultMrpPerBaseUnitPaisa,
            updatedAt: nowIso,
          });
        }
      }
      await database.batches.put(plan.batch);
      if (plan.quantityDelta !== 0 || plan.looseDelta !== 0) {
        await database.stockMovements.add({
          id: newId("movement"),
          productId,
          batchId: plan.batch.id,
          movementType: "count_adjustment",
          quantityChangeBaseUnits: plan.quantityDelta,
          looseQuantityChange: plan.looseDelta,
          referenceType: "stock_edit",
          referenceId: plan.batch.id,
          reason: batchInput.reason.trim() || "পরিমাণ ঠিক করা হয়েছে",
          deviceId,
          createdAt: nowIso,
        });
      }
      await recordEvent(database, {
        deviceId,
        type: "stock_edited",
        entityType: "batch",
        entityId: plan.batch.id,
        payload: {
          productId,
          quantityDelta: plan.quantityDelta,
          priceChanged: plan.priceChanged,
        },
      });
    },
  );
  return { plan, saved: true };
}

/** Product-only edit for a medicine with no batch yet (price/name fix). */
export async function editProductOnly(
  productId: string,
  productInput: ProductEditInput,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<void> {
  const product = await database.products.get(productId);
  if (!product) throw new Error("ওষুধ পাওয়া যায়নি");
  if (!productInput.brandName.trim()) throw new Error("ওষুধের নাম দিন");
  const nowIso = asOfDate.toISOString();
  const deviceId = await getDeviceId(database);
  await database.transaction("rw", database.products, database.batches, database.events, async () => {
    const updated = {
      ...product,
      brandName: productInput.brandName.trim(),
      genericName: productInput.genericName.trim(),
      strength: productInput.strength.trim(),
      dosageForm: productInput.dosageForm.trim() || product.dosageForm,
      company: productInput.company.trim(),
      piecesPerStrip: Math.max(1, productInput.piecesPerStrip),
      stripsPerBox: Math.max(1, productInput.stripsPerBox),
      defaultMrpPerStripPaisa:
        productInput.piecesPerStrip > 1 ? productInput.mrpPerStripPaisa : null,
      defaultMrpPerBaseUnitPaisa: productInput.mrpPerBaseUnitPaisa,
      lowStockThresholdBaseUnits: productInput.lowStockThresholdBaseUnits,
      aliases: productInput.aliases.map((a) => a.trim()).filter(Boolean),
      isAntibiotic: productInput.isAntibiotic,
      isPrescriptionOnly: productInput.isPrescriptionOnly,
      isControlled: productInput.isControlled ?? product.isControlled,
      updatedAt: nowIso,
    };
    await database.products.put(updated);
    const batches = await database.batches
      .where("productId")
      .equals(productId)
      .toArray();
    for (const batch of batches) {
      await database.batches.put({
        ...batch,
        mrpPerStripPaisa: updated.defaultMrpPerStripPaisa,
        mrpPerBaseUnitPaisa: updated.defaultMrpPerBaseUnitPaisa,
        updatedAt: nowIso,
      });
    }
    await recordEvent(database, {
      deviceId,
      type: "stock_edited",
      entityType: "product",
      entityId: productId,
      payload: { productOnly: true },
    });
  });
}
