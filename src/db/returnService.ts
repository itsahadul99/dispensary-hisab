import {
  planCustomerReturn,
  type ReturnCondition,
  type ReturnForm,
} from "../domain/saleReturn";
import {
  db,
  getDeviceId,
  newId,
  type DispensaryDb,
  type SaleItemRecord,
  type SaleRecord,
  type SaleReturnRecord,
} from "./database";
import { recordEvent } from "./eventService";
import { businessDateOf, SaleError } from "./saleService";

export interface CustomerReturnInput {
  /** Client id: the same id twice records one return (double-tap safe). */
  returnId: string;
  saleItemId: string;
  quantityBaseUnits: number;
  form: ReturnForm;
  condition: ReturnCondition;
  /** Owner-chosen refund; omit for the proportional net price. */
  refundPaisa?: number | null;
  note?: string | null;
  asOfDate?: Date;
}

export async function recordCustomerReturn(
  input: CustomerReturnInput,
  database: DispensaryDb = db,
): Promise<{ record: SaleReturnRecord; alreadyExisted: boolean }> {
  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);
  const result = await database.transaction(
    "rw",
    [
      database.sales,
      database.saleItems,
      database.batches,
      database.products,
      database.stockMovements,
      database.cashLedger,
      database.saleReturns,
    ],
    async () => {
      const existing = await database.saleReturns.get(input.returnId);
      if (existing) return { record: existing, alreadyExisted: true };

      const item = await database.saleItems.get(input.saleItemId);
      if (!item) throw new SaleError("ITEM_NOT_FOUND", "বিক্রির আইটেম পাওয়া যায়নি");
      const sale = await database.sales.get(item.saleId);
      if (!sale || sale.status !== "completed") {
        throw new SaleError("SALE_NOT_ACTIVE", "এই বিক্রি বাতিল বা পাওয়া যায়নি");
      }
      const prior = await database.saleReturns
        .where("saleItemId")
        .equals(item.id)
        .toArray();
      const alreadyReturned = prior.reduce(
        (sum, r) => sum + r.quantityBaseUnits,
        0,
      );
      const batch = item.batchId
        ? ((await database.batches.get(item.batchId)) ?? null)
        : null;
      const planned = planCustomerReturn({
        item,
        sale,
        alreadyReturnedBaseUnits: alreadyReturned,
        quantityBaseUnits: input.quantityBaseUnits,
        form: input.form,
        condition: input.condition,
        refundPaisa: input.refundPaisa ?? null,
        batch,
        asOfDate: now,
      });
      if (!planned.ok) throw new SaleError(planned.reason, planned.messageBangla);
      const plan = planned.plan;

      if (plan.updatedBatch) {
        await database.batches.put({ ...plan.updatedBatch, updatedAt: nowIso });
      }
      const record: SaleReturnRecord = {
        id: input.returnId,
        saleId: sale.id,
        saleItemId: item.id,
        productId: item.productId,
        batchId: item.batchId,
        productNameSnapshot: item.productNameSnapshot,
        quantityBaseUnits: plan.quantityBaseUnits,
        form: input.form,
        condition: input.condition,
        restocked: plan.restock,
        refundPaisa: plan.refundPaisa,
        costPaisa: plan.costPaisa,
        note: input.note?.trim() || plan.notRestockedReasonBangla,
        businessDate,
        deviceId,
        createdAt: nowIso,
      };
      await database.saleReturns.add(record);
      await database.stockMovements.add({
        id: newId("movement"),
        productId: item.productId,
        batchId: item.batchId,
        // Not restocked: history is kept as a damage record with no shelf change.
        movementType: plan.restock ? "sale_return" : "damage",
        quantityChangeBaseUnits: plan.restock ? plan.quantityBaseUnits : 0,
        looseQuantityChange:
          plan.restock && input.form === "loose" ? plan.quantityBaseUnits : 0,
        referenceType: "customer_return",
        referenceId: record.id,
        reason: plan.restock
          ? "গ্রাহক ফেরত"
          : `গ্রাহক ফেরত — ${plan.notRestockedReasonBangla ?? ""}`,
        deviceId,
        createdAt: nowIso,
      });
      if (plan.refundPaisa > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "customer_refund",
          amountPaisa: -plan.refundPaisa,
          referenceType: "customer_return",
          referenceId: record.id,
          note: `ফেরত: ${item.productNameSnapshot}`,
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      return { record, alreadyExisted: false };
    },
  );
  if (!result.alreadyExisted) {
    await recordEvent(database, {
      deviceId,
      type: "customer_return",
      entityType: "saleReturn",
      entityId: result.record.id,
      payload: {
        saleId: result.record.saleId,
        quantityBaseUnits: result.record.quantityBaseUnits,
        refundPaisa: result.record.refundPaisa,
        restocked: result.record.restocked,
        condition: result.record.condition,
      },
    });
  }
  return result;
}

export interface ReturnableSale {
  sale: SaleRecord;
  items: {
    item: SaleItemRecord;
    returnedBaseUnits: number;
    leftBaseUnits: number;
  }[];
}

/** Completed sales from the last `days`, newest first, with what is still returnable. */
export async function listReturnableSales(
  days = 30,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<ReturnableSale[]> {
  const since = new Date(asOfDate.getTime() - days * 24 * 60 * 60 * 1000);
  const sales = (await database.sales.where("status").equals("completed").toArray())
    .filter((s) => s.createdAt >= since.toISOString())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60);
  const [items, returns] = await Promise.all([
    database.saleItems.toArray(),
    database.saleReturns.toArray(),
  ]);
  const returnedByItem = new Map<string, number>();
  for (const r of returns) {
    returnedByItem.set(
      r.saleItemId,
      (returnedByItem.get(r.saleItemId) ?? 0) + r.quantityBaseUnits,
    );
  }
  return sales.map((sale) => ({
    sale,
    items: items
      .filter((i) => i.saleId === sale.id)
      .map((item) => {
        const returnedBaseUnits = returnedByItem.get(item.id) ?? 0;
        return {
          item,
          returnedBaseUnits,
          leftBaseUnits: Math.max(0, item.quantityBaseUnits - returnedBaseUnits),
        };
      }),
  }));
}

/** Profit impact of the day's returns (refund given minus cost recovered). */
export async function returnsProfitImpactForDate(
  businessDate: string,
  database: DispensaryDb = db,
): Promise<number> {
  const rows = await database.saleReturns
    .where("businessDate")
    .equals(businessDate)
    .toArray();
  return rows.reduce(
    (sum, r) =>
      sum - (r.refundPaisa - (r.restocked ? r.costPaisa : 0)),
    0,
  );
}
