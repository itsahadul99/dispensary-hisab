import {
  cartLinesFromSaleItems,
  planSale,
  planUndoSale,
  type CartLine,
  type SalePlanOptions,
} from "../domain/saleCart";
import type { DiscountInput, RoundingMode } from "../domain/money";
import {
  db,
  getDeviceId,
  newId,
  type AntibioticRegisterRecord,
  type DispensaryDb,
  type HeldBillRecord,
  type SaleItemRecord,
  type SaleRecord,
} from "./database";
import { recordEvent } from "./eventService";

export class SaleError extends Error {
  reason: string;
  constructor(reason: string, messageBangla: string) {
    super(messageBangla);
    this.reason = reason;
  }
}

export function businessDateOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface CompleteSaleInput extends SalePlanOptions {
  /** Client-generated id: double-tap Done with the same id creates one sale. */
  saleId: string;
  lines: CartLine[];
  /** Edit flow: reverse this completed sale in the same transaction. */
  replaceSaleId?: string | null;
  /** Held bill being completed, deleted on success. */
  heldBillId?: string | null;
}

export interface CompleteSaleResult {
  sale: SaleRecord;
  items: SaleItemRecord[];
  alreadyExisted: boolean;
}

export async function completeSale(
  input: CompleteSaleInput,
  database: DispensaryDb = db,
): Promise<CompleteSaleResult> {
  const existing = await database.sales.get(input.saleId);
  if (existing && existing.status === "completed") {
    const items = await database.saleItems
      .where("saleId")
      .equals(existing.id)
      .toArray();
    return { sale: existing, items, alreadyExisted: true };
  }

  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);

  return database.transaction(
    "rw",
    [
      database.products,
      database.batches,
      database.sales,
      database.saleItems,
      database.stockMovements,
      database.cashLedger,
      database.antibioticRegister,
      database.saleReturns,
      database.heldBills,
      database.events,
    ],
    async () => {
      // Re-check inside the transaction (double tap / concurrent submit).
      const dup = await database.sales.get(input.saleId);
      if (dup && dup.status === "completed") {
        const items = await database.saleItems
          .where("saleId")
          .equals(dup.id)
          .toArray();
        return { sale: dup, items, alreadyExisted: true };
      }

      // Receipt number: 1, 2, 3… per business day. An edited sale keeps the
      // number of the bill it replaces, so the customer's slip stays valid.
      const replaced = input.replaceSaleId
        ? await database.sales.get(input.replaceSaleId)
        : undefined;
      const todays = await database.sales
        .where("businessDate")
        .equals(businessDate)
        .toArray();
      const receiptNo =
        replaced?.receiptNo ??
        todays.reduce((max, s) => Math.max(max, s.receiptNo ?? 0), 0) + 1;

      if (input.replaceSaleId) {
        await reverseSaleInTransaction(
          input.replaceSaleId,
          database,
          deviceId,
          now,
        );
      }

      const [products, batches] = await Promise.all([
        database.products.toArray(),
        database.batches.toArray(),
      ]);
      const result = planSale(products, batches, input.lines, input);
      if (!result.ok) throw new SaleError(result.reason, result.messageBangla);
      const plan = result.plan;

      const sale: SaleRecord = {
        id: input.saleId,
        businessDate,
        subtotalPaisa: plan.subtotalPaisa,
        discountPaisa: plan.discountPaisa,
        roundingAdjustmentPaisa: plan.roundingAdjustmentPaisa,
        totalPaisa: plan.totalPaisa,
        cashReceivedPaisa: plan.cashReceivedPaisa,
        changePaisa: plan.changePaisa,
        bakiPaisa: plan.bakiPaisa,
        bakiName: input.bakiName?.trim() || null,
        prescriptionReference: input.prescriptionReference?.trim() || null,
        status: "completed",
        receiptNo,
        stockMismatch: plan.stockMismatch,
        deviceId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const items: SaleItemRecord[] = plan.items.map((item) => ({
        id: newId("sale-item"),
        saleId: sale.id,
        productId: item.productId,
        batchId: item.batchId,
        productNameSnapshot: item.productNameSnapshot,
        quantityBaseUnits: item.quantityBaseUnits,
        soldAs: item.soldAs,
        unitPricePaisa: item.unitPricePaisa,
        lineTotalPaisa: item.lineTotalPaisa,
        costTotalPaisa: item.costTotalPaisa,
      }));

      for (const batch of plan.updatedBatches) {
        await database.batches.put({ ...batch, updatedAt: nowIso });
      }
      await database.sales.put(sale);
      await database.saleItems.bulkAdd(items);
      await database.stockMovements.bulkAdd(
        plan.movements.map((m) => ({
          id: newId("movement"),
          productId: m.productId,
          batchId: m.batchId,
          movementType: m.movementType,
          quantityChangeBaseUnits: m.quantityChangeBaseUnits,
          looseQuantityChange: m.looseQuantityChange,
          referenceType: "sale",
          referenceId: sale.id,
          reason: m.reason ?? null,
          deviceId,
          createdAt: nowIso,
        })),
      );
      if (plan.cashReceivedPaisa > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "cash_sale",
          amountPaisa: plan.cashReceivedPaisa,
          referenceType: "sale",
          referenceId: sale.id,
          note: plan.bakiPaisa > 0 ? `বাকি: ${sale.bakiName ?? ""}` : null,
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      if (plan.registerEntries.length > 0) {
        const entries: AntibioticRegisterRecord[] = plan.registerEntries.map(
          (e) => ({
            id: newId("antibiotic"),
            kind: e.kind,
            saleId: sale.id,
            productId: e.productId,
            productNameSnapshot: e.productNameSnapshot,
            strength: e.strength,
            quantityBaseUnits: e.quantityBaseUnits,
            prescriptionReference: e.prescriptionReference,
            totalPaisa: e.totalPaisa,
            businessDate,
            status: "active",
            createdAt: nowIso,
          }),
        );
        await database.antibioticRegister.bulkAdd(entries);
      }
      if (input.heldBillId) await database.heldBills.delete(input.heldBillId);
      await recordEvent(database, {
        deviceId,
        type: "sale_completed",
        entityType: "sale",
        entityId: sale.id,
        payload: {
          totalPaisa: sale.totalPaisa,
          cashReceivedPaisa: sale.cashReceivedPaisa,
          bakiPaisa: sale.bakiPaisa,
          itemLines: items.length,
          businessDate,
        },
      });

      return { sale, items, alreadyExisted: false };
    },
  );
}

/** Reverse a completed sale; caller must already be inside a rw transaction. */
async function reverseSaleInTransaction(
  saleId: string,
  database: DispensaryDb,
  deviceId: string,
  now: Date,
): Promise<SaleRecord> {
  const sale = await database.sales.get(saleId);
  if (!sale) throw new SaleError("SALE_NOT_FOUND", "বিক্রি পাওয়া যায়নি");
  if (sale.status !== "completed")
    throw new SaleError("SALE_NOT_COMPLETED", "এই বিক্রি আগেই বাতিল");
  if ((await database.saleReturns.where("saleId").equals(saleId).count()) > 0) {
    throw new SaleError(
      "HAS_RETURNS",
      "এই বিক্রি থেকে ফেরত নেওয়া হয়েছে, তাই বাতিল/সংশোধন করা যাবে না",
    );
  }
  const items = await database.saleItems
    .where("saleId")
    .equals(saleId)
    .toArray();
  const movements = await database.stockMovements
    .where("referenceId")
    .equals(saleId)
    .toArray();
  const batches = await database.batches.toArray();
  const undo = planUndoSale(
    batches,
    items,
    movements.filter((m) => m.movementType === "sale"),
    sale.cashReceivedPaisa,
    now,
  );
  const nowIso = now.toISOString();
  for (const batch of undo.restoredBatches) {
    await database.batches.put({ ...batch, updatedAt: nowIso });
  }
  await database.stockMovements.bulkAdd(
    undo.movements.map((m) => ({
      id: newId("movement"),
      productId: m.productId,
      batchId: m.batchId,
      movementType: m.movementType,
      quantityChangeBaseUnits: m.quantityChangeBaseUnits,
      looseQuantityChange: m.looseQuantityChange,
      referenceType: "sale_undo",
      referenceId: sale.id,
      reason: m.reason ?? null,
      deviceId,
      createdAt: nowIso,
    })),
  );
  if (undo.cashRefundPaisa > 0) {
    await database.cashLedger.add({
      id: newId("cash"),
      type: "customer_refund",
      amountPaisa: -undo.cashRefundPaisa,
      referenceType: "sale_undo",
      referenceId: sale.id,
      note: "বিক্রি বাতিল/সংশোধন",
      deviceId,
      createdAt: nowIso,
      businessDate: businessDateOf(now),
    });
  }
  const register = await database.antibioticRegister
    .where("saleId")
    .equals(saleId)
    .toArray();
  for (const entry of register) {
    await database.antibioticRegister.put({ ...entry, status: "cancelled" });
  }
  const cancelled: SaleRecord = {
    ...sale,
    status: "cancelled",
    updatedAt: nowIso,
  };
  await database.sales.put(cancelled);
  return cancelled;
}

export async function undoSale(
  saleId: string,
  database: DispensaryDb = db,
): Promise<SaleRecord> {
  const deviceId = await getDeviceId(database);
  const cancelled = await database.transaction(
    "rw",
    [
      database.batches,
      database.sales,
      database.saleItems,
      database.stockMovements,
      database.cashLedger,
      database.antibioticRegister,
      database.saleReturns,
    ],
    () => reverseSaleInTransaction(saleId, database, deviceId, new Date()),
  );
  await recordEvent(database, {
    deviceId,
    type: "sale_undone",
    entityType: "sale",
    entityId: saleId,
    payload: { totalPaisa: cancelled.totalPaisa },
  });
  return cancelled;
}

export async function getLastCompletedSale(
  database: DispensaryDb = db,
): Promise<{
  sale: SaleRecord;
  items: SaleItemRecord[];
  hasReturns: boolean;
} | null> {
  const sales = await database.sales
    .where("status")
    .equals("completed")
    .toArray();
  if (sales.length === 0) return null;
  sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sale = sales[0];
  const items = await database.saleItems
    .where("saleId")
    .equals(sale.id)
    .toArray();
  const hasReturns =
    (await database.saleReturns.where("saleId").equals(sale.id).count()) > 0;
  return { sale, items, hasReturns };
}

/** Product ids from recent completed sales, most recent first. */
export async function getRecentProductIds(
  limit = 8,
  database: DispensaryDb = db,
): Promise<string[]> {
  const sales = await database.sales
    .where("status")
    .equals("completed")
    .toArray();
  sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const seen: string[] = [];
  for (const sale of sales.slice(0, 30)) {
    const items = await database.saleItems
      .where("saleId")
      .equals(sale.id)
      .toArray();
    for (const item of items) {
      if (!seen.includes(item.productId)) seen.push(item.productId);
      if (seen.length >= limit) return seen;
    }
  }
  return seen;
}

export interface HeldBillInput {
  lines: CartLine[];
  discount: DiscountInput | null;
  roundingMode: RoundingMode;
  totalPaisa: number;
}

export async function holdBill(
  input: HeldBillInput,
  database: DispensaryDb = db,
): Promise<HeldBillRecord> {
  if (input.lines.length === 0) throw new SaleError("EMPTY_CART", "কার্ট খালি");
  const now = new Date().toISOString();
  const record: HeldBillRecord = {
    id: newId("held"),
    itemsJson: JSON.stringify(input.lines),
    discountJson: input.discount ? JSON.stringify(input.discount) : null,
    roundingMode: input.roundingMode,
    totalPaisa: input.totalPaisa,
    itemCount: input.lines.reduce((s, l) => s + l.quantity, 0),
    createdAt: now,
    updatedAt: now,
  };
  await database.heldBills.add(record);
  await recordEvent(database, {
    type: "bill_held",
    entityType: "heldBill",
    entityId: record.id,
    payload: { totalPaisa: record.totalPaisa, itemCount: record.itemCount },
  });
  return record;
}

export async function listHeldBills(
  database: DispensaryDb = db,
): Promise<HeldBillRecord[]> {
  const bills = await database.heldBills.toArray();
  return bills.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function parseHeldBill(bill: HeldBillRecord): HeldBillInput {
  return {
    lines: JSON.parse(bill.itemsJson) as CartLine[],
    discount: bill.discountJson
      ? (JSON.parse(bill.discountJson) as DiscountInput)
      : null,
    roundingMode: (bill.roundingMode as RoundingMode) || "exact",
    totalPaisa: bill.totalPaisa,
  };
}

export async function deleteHeldBill(
  id: string,
  database: DispensaryDb = db,
): Promise<void> {
  await database.heldBills.delete(id);
  await recordEvent(database, {
    type: "held_bill_deleted",
    entityType: "heldBill",
    entityId: id,
  });
}

export async function listAntibioticRegister(
  limit = 20,
  database: DispensaryDb = db,
  kind: "antibiotic" | "controlled" = "antibiotic",
): Promise<AntibioticRegisterRecord[]> {
  const entries = (
    await database.antibioticRegister.where("status").equals("active").toArray()
  ).filter((e) => (e.kind ?? "antibiotic") === kind);
  return entries
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export { cartLinesFromSaleItems };
