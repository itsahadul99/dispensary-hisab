import { tr } from "../i18n";
import {
  buildShoppingList,
  calculateSupplierBalances,
  planPurchase,
  planSupplierPayment,
  type PurchaseLineInput,
  type PurchasePlan,
  type PurchaseSourceType,
  type ShoppingListEntry,
  type SupplierBalanceRow,
} from "../domain/purchasePlan";
import type { Batch } from "../domain/types";
import {
  db,
  getDeviceId,
  newId,
  type DispensaryDb,
  type PurchaseItemRecord,
  type PurchaseRecord,
  type ShoppingListItemRecord,
  type SupplierLedgerRecord,
  type SupplierRecord,
} from "./database";
import { recordEvent } from "./eventService";
import { businessDateOf } from "./saleService";

export class PurchaseError extends Error {
  reason: string;
  constructor(reason: string, messageBangla: string) {
    super(messageBangla);
    this.reason = reason;
  }
}

export interface CompletePurchaseInput {
  /** Client-generated id: double-tap Done with the same id creates one purchase. */
  purchaseId: string;
  sourceType: PurchaseSourceType;
  supplierId?: string | null;
  /** New supplier/shop name typed by owner; reused if a same-name supplier exists. */
  newSupplierName?: string | null;
  lines: PurchaseLineInput[];
  totalBillPaisa?: number | null;
  cashPaidPaisa: number;
  transportExpensePaisa?: number;
  invoiceNumber?: string | null;
  /** Optional memo photo (downscaled JPEG data URL); purchase works without it. */
  memoPhotoDataUrl?: string | null;
  pendingEntry?: boolean;
  /** Manual shopping-list items ticked for this purchase; marked bought on save. */
  boughtShoppingItemIds?: string[];
  asOfDate?: Date;
}

export interface CompletePurchaseResult {
  purchase: PurchaseRecord;
  items: PurchaseItemRecord[];
  plan: PurchasePlan;
  alreadyExisted: boolean;
}

async function resolveSupplier(
  input: { supplierId?: string | null; newSupplierName?: string | null },
  database: DispensaryDb,
  nowIso: string,
): Promise<SupplierRecord | null> {
  if (input.supplierId) {
    const supplier = await database.suppliers.get(input.supplierId);
    if (!supplier)
      throw new PurchaseError("SUPPLIER_NOT_FOUND", "সরবরাহকারী পাওয়া যায়নি");
    return supplier;
  }
  const name = input.newSupplierName?.trim();
  if (!name) return null;
  const all = await database.suppliers.toArray();
  const existing = all.find(
    (s) => s.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (existing) return existing;
  const supplier: SupplierRecord = {
    id: newId("supplier"),
    name,
    phone: null,
    company: null,
    openingDuePaisa: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await database.suppliers.add(supplier);
  await recordEvent(database, {
    type: "supplier_added",
    entityType: "supplier",
    entityId: supplier.id,
    payload: { name: supplier.name, openingDuePaisa: supplier.openingDuePaisa },
  });
  return supplier;
}

async function persistPurchaseLines(
  purchase: PurchaseRecord,
  plan: PurchasePlan,
  database: DispensaryDb,
  deviceId: string,
  nowIso: string,
): Promise<PurchaseItemRecord[]> {
  const items: PurchaseItemRecord[] = [];
  for (const item of plan.items) {
    const batch: Batch = {
      id: newId("batch"),
      productId: item.productId,
      supplierId: purchase.supplierId,
      batchNumber: item.batchNumber,
      expiryYearMonth: item.expiryYearMonth,
      mrpPerStripPaisa: item.mrpPerStripPaisa,
      mrpPerBaseUnitPaisa: item.mrpPerBaseUnitPaisa,
      costPerBaseUnitPaisa: item.costPerBaseUnitPaisa,
      totalCostRemainingPaisa: item.lineTotalCostPaisa,
      originalQuantityBaseUnits: item.totalBaseUnits,
      quantityBaseUnits: item.totalBaseUnits,
      looseQuantityBaseUnits: item.looseBaseUnits,
      status: "active",
      purchaseId: purchase.id,
      isDemo: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await database.batches.add(batch);
    const record: PurchaseItemRecord = {
      id: newId("purchase-item"),
      purchaseId: purchase.id,
      productId: item.productId,
      batchId: batch.id,
      quantityBaseUnits: item.paidBaseUnits,
      freeQuantityBaseUnits: item.freeBaseUnits,
      lineTotalCostPaisa: item.lineTotalCostPaisa,
      expiryYearMonth: item.expiryYearMonth,
      batchNumber: item.batchNumber,
    };
    items.push(record);
    await database.stockMovements.add({
      id: newId("movement"),
      productId: item.productId,
      batchId: batch.id,
      movementType: "purchase",
      quantityChangeBaseUnits: item.totalBaseUnits,
      looseQuantityChange: item.looseBaseUnits,
      referenceType: "purchase",
      referenceId: purchase.id,
      reason: item.freeBaseUnits > 0 ? `বোনাস ${item.freeBaseUnits}` : null,
      deviceId,
      createdAt: nowIso,
    });
  }
  if (items.length > 0) await database.purchaseItems.bulkAdd(items);
  return items;
}

export async function completePurchase(
  input: CompletePurchaseInput,
  database: DispensaryDb = db,
): Promise<CompletePurchaseResult> {
  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);

  return database.transaction(
    "rw",
    [
      database.products,
      database.suppliers,
      database.purchases,
      database.purchaseItems,
      database.batches,
      database.stockMovements,
      database.cashLedger,
      database.supplierLedger,
      database.shoppingListItems,
      database.events,
    ],
    async () => {
      const dup = await database.purchases.get(input.purchaseId);
      if (dup) {
        const items = await database.purchaseItems
          .where("purchaseId")
          .equals(dup.id)
          .toArray();
        // Rebuild a minimal plan view for the caller; nothing is written twice.
        const plan: PurchasePlan = {
          sourceType: dup.sourceType,
          supplierId: dup.supplierId,
          status:
            dup.status === "pending_entry" ? "pending_entry" : "completed",
          items: [],
          lineCostTotalPaisa: items.reduce(
            (s, i) => s + i.lineTotalCostPaisa,
            0,
          ),
          totalBillPaisa: dup.totalBillPaisa,
          cashPaidPaisa: dup.cashPaidPaisa,
          duePaisa: dup.duePaisa,
          transportExpensePaisa: dup.transportExpensePaisa,
          drawerCashChangePaisa: -(
            dup.cashPaidPaisa + dup.transportExpensePaisa
          ),
          supplierBalanceChangePaisa: dup.duePaisa,
          totalStockBaseUnitsAdded: 0,
          warningsBangla: [],
        };
        return { purchase: dup, items, plan, alreadyExisted: true };
      }

      const supplier = await resolveSupplier(input, database, nowIso);
      const products = await database.products.toArray();
      const result = planPurchase(products, input.lines, {
        sourceType: input.sourceType,
        supplierId: supplier?.id ?? null,
        totalBillPaisa: input.totalBillPaisa ?? null,
        cashPaidPaisa: input.cashPaidPaisa,
        transportExpensePaisa: input.transportExpensePaisa ?? 0,
        invoiceNumber: input.invoiceNumber ?? null,
        pendingEntry: input.pendingEntry,
        asOfDate: now,
      });
      if (!result.ok)
        throw new PurchaseError(result.reason, result.messageBangla);
      const plan = result.plan;

      const purchase: PurchaseRecord = {
        id: input.purchaseId,
        sourceType: input.sourceType,
        supplierId: supplier?.id ?? null,
        invoiceNumber: input.invoiceNumber?.trim() || null,
        memoPhotoDataUrl: input.memoPhotoDataUrl ?? null,
        totalBillPaisa: plan.totalBillPaisa,
        cashPaidPaisa: plan.cashPaidPaisa,
        duePaisa: plan.duePaisa,
        transportExpensePaisa: plan.transportExpensePaisa,
        status: plan.status,
        businessDate,
        deviceId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await database.purchases.add(purchase);
      const items =
        plan.status === "completed"
          ? await persistPurchaseLines(
              purchase,
              plan,
              database,
              deviceId,
              nowIso,
            )
          : [];

      if (plan.cashPaidPaisa > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "supplier_payment",
          amountPaisa: -plan.cashPaidPaisa,
          referenceType: "purchase",
          referenceId: purchase.id,
          note: supplier ? `কেনা: ${supplier.name}` : "কেনা",
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      if (plan.transportExpensePaisa > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "shop_expense",
          amountPaisa: -plan.transportExpensePaisa,
          referenceType: "purchase_transport",
          referenceId: purchase.id,
          note: "যাতায়াত খরচ",
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      if (supplier && plan.duePaisa !== 0) {
        await database.supplierLedger.add({
          id: newId("supplier-ledger"),
          supplierId: supplier.id,
          type: "purchase_due",
          balanceDeltaPaisa: plan.duePaisa,
          referenceType: "purchase",
          referenceId: purchase.id,
          note: plan.status === "pending_entry" ? "কেনা এন্ট্রি বাকি" : null,
          businessDate,
          deviceId,
          createdAt: nowIso,
        });
        await database.suppliers.put({ ...supplier, updatedAt: nowIso });
      }
      for (const itemId of input.boughtShoppingItemIds ?? []) {
        const shoppingItem = await database.shoppingListItems.get(itemId);
        if (shoppingItem && shoppingItem.status === "open") {
          await database.shoppingListItems.put({
            ...shoppingItem,
            status: "bought",
            updatedAt: nowIso,
          });
        }
      }
      await recordEvent(database, {
        deviceId,
        type: "purchase_completed",
        entityType: "purchase",
        entityId: purchase.id,
        payload: {
          totalBillPaisa: purchase.totalBillPaisa,
          cashPaidPaisa: purchase.cashPaidPaisa,
          duePaisa: purchase.duePaisa,
          status: purchase.status,
          sourceType: purchase.sourceType,
          businessDate,
        },
      });
      return { purchase, items, plan, alreadyExisted: false };
    },
  );
}

export interface CompletePendingInput {
  purchaseId: string;
  lines: PurchaseLineInput[];
  /** Corrected bill/cash if the quick-receive figures were wrong; deltas are ledgered. */
  totalBillPaisa?: number | null;
  cashPaidPaisa?: number | null;
  invoiceNumber?: string | null;
  memoPhotoDataUrl?: string | null;
  boughtShoppingItemIds?: string[];
  asOfDate?: Date;
}

/** Enter the lines for a pending quick-receive; stock increases only now. */
export async function completePendingPurchase(
  input: CompletePendingInput,
  database: DispensaryDb = db,
): Promise<CompletePurchaseResult> {
  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);

  return database.transaction(
    "rw",
    [
      database.products,
      database.suppliers,
      database.purchases,
      database.purchaseItems,
      database.batches,
      database.stockMovements,
      database.cashLedger,
      database.supplierLedger,
      database.shoppingListItems,
      database.events,
    ],
    async () => {
      const purchase = await database.purchases.get(input.purchaseId);
      if (!purchase)
        throw new PurchaseError("PURCHASE_NOT_FOUND", "কেনা পাওয়া যায়নি");
      if (purchase.status !== "pending_entry") {
        throw new PurchaseError("NOT_PENDING", "এই কেনা আগেই সম্পূর্ণ");
      }
      const totalBillPaisa = input.totalBillPaisa ?? purchase.totalBillPaisa;
      const cashPaidPaisa = input.cashPaidPaisa ?? purchase.cashPaidPaisa;
      const products = await database.products.toArray();
      const result = planPurchase(products, input.lines, {
        sourceType: purchase.sourceType,
        supplierId: purchase.supplierId,
        totalBillPaisa,
        cashPaidPaisa,
        transportExpensePaisa: purchase.transportExpensePaisa,
        invoiceNumber: input.invoiceNumber ?? purchase.invoiceNumber,
        asOfDate: now,
      });
      if (!result.ok)
        throw new PurchaseError(result.reason, result.messageBangla);
      const plan = result.plan;

      const updated: PurchaseRecord = {
        ...purchase,
        totalBillPaisa: plan.totalBillPaisa,
        cashPaidPaisa: plan.cashPaidPaisa,
        duePaisa: plan.duePaisa,
        invoiceNumber: input.invoiceNumber?.trim() || purchase.invoiceNumber,
        memoPhotoDataUrl: input.memoPhotoDataUrl ?? purchase.memoPhotoDataUrl,
        status: "completed",
        updatedAt: nowIso,
      };
      await database.purchases.put(updated);
      const items = await persistPurchaseLines(
        updated,
        plan,
        database,
        deviceId,
        nowIso,
      );

      const cashDelta = plan.cashPaidPaisa - purchase.cashPaidPaisa;
      if (cashDelta > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "supplier_payment",
          amountPaisa: -cashDelta,
          referenceType: "purchase_correction",
          referenceId: purchase.id,
          note: "কেনা সংশোধন",
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      } else if (cashDelta < 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "supplier_cash_return",
          amountPaisa: -cashDelta,
          referenceType: "purchase_correction",
          referenceId: purchase.id,
          note: "কেনা সংশোধন ফেরত",
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      const dueDelta = plan.duePaisa - purchase.duePaisa;
      if (purchase.supplierId && dueDelta !== 0) {
        await database.supplierLedger.add({
          id: newId("supplier-ledger"),
          supplierId: purchase.supplierId,
          type: "adjustment",
          balanceDeltaPaisa: dueDelta,
          referenceType: "purchase_correction",
          referenceId: purchase.id,
          note: "কেনা এন্ট্রি সম্পূর্ণ",
          businessDate,
          deviceId,
          createdAt: nowIso,
        });
      }
      for (const itemId of input.boughtShoppingItemIds ?? []) {
        const shoppingItem = await database.shoppingListItems.get(itemId);
        if (shoppingItem && shoppingItem.status === "open") {
          await database.shoppingListItems.put({
            ...shoppingItem,
            status: "bought",
            updatedAt: nowIso,
          });
        }
      }
      await recordEvent(database, {
        deviceId,
        type: "pending_purchase_completed",
        entityType: "purchase",
        entityId: updated.id,
        payload: {
          totalBillPaisa: updated.totalBillPaisa,
          cashPaidPaisa: updated.cashPaidPaisa,
          duePaisa: updated.duePaisa,
          businessDate,
        },
      });
      return { purchase: updated, items, plan, alreadyExisted: false };
    },
  );
}

export async function listPendingPurchases(
  database: DispensaryDb = db,
): Promise<PurchaseRecord[]> {
  const pending = await database.purchases
    .where("status")
    .equals("pending_entry")
    .toArray();
  return pending.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addSupplier(
  name: string,
  database: DispensaryDb = db,
): Promise<SupplierRecord> {
  const nowIso = new Date().toISOString();
  const supplier = await database.transaction(
    "rw",
    database.suppliers,
    async () => {
      const resolved = await resolveSupplier(
        { newSupplierName: name },
        database,
        nowIso,
      );
      if (!resolved)
        throw new PurchaseError("SUPPLIER_NAME_REQUIRED", "সরবরাহকারীর নাম দিন");
      return resolved;
    },
  );
  await recordEvent(database, {
    type: "supplier_added",
    entityType: "supplier",
    entityId: supplier.id,
    payload: { name: supplier.name },
  });
  return supplier;
}

/** Recent suppliers first (last purchase/payment), for one-tap chips. */
export async function listSuppliersByRecent(
  database: DispensaryDb = db,
): Promise<SupplierRecord[]> {
  const suppliers = await database.suppliers.toArray();
  return suppliers.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listSupplierBalances(
  database: DispensaryDb = db,
): Promise<SupplierBalanceRow[]> {
  const [suppliers, ledger] = await Promise.all([
    database.suppliers.toArray(),
    database.supplierLedger.toArray(),
  ]);
  return calculateSupplierBalances(suppliers, ledger);
}

export interface SupplierPaymentInput {
  /** Client-generated id; same id twice records one payment. */
  paymentId: string;
  supplierId: string;
  amountPaisa: number;
  note?: string | null;
  asOfDate?: Date;
}

export async function recordSupplierPayment(
  input: SupplierPaymentInput,
  database: DispensaryDb = db,
): Promise<{
  ledger: SupplierLedgerRecord;
  balanceAfterPaisa: number;
  alreadyExisted: boolean;
}> {
  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);

  return database.transaction(
    "rw",
    [database.suppliers, database.supplierLedger, database.cashLedger, database.events],
    async () => {
      const existing = await database.supplierLedger.get(input.paymentId);
      const balances = await listSupplierBalances(database);
      if (existing) {
        const row = balances.find((b) => b.supplierId === existing.supplierId);
        return {
          ledger: existing,
          balanceAfterPaisa: row?.balancePaisa ?? 0,
          alreadyExisted: true,
        };
      }
      const supplier = await database.suppliers.get(input.supplierId);
      if (!supplier)
        throw new PurchaseError("SUPPLIER_NOT_FOUND", "সরবরাহকারী পাওয়া যায়নি");
      const balanceBefore =
        balances.find((b) => b.supplierId === supplier.id)?.balancePaisa ?? 0;
      const result = planSupplierPayment(
        supplier.id,
        balanceBefore,
        input.amountPaisa,
      );
      if (!result.ok)
        throw new PurchaseError(result.reason, result.messageBangla);

      const ledger: SupplierLedgerRecord = {
        id: input.paymentId,
        supplierId: supplier.id,
        type: "payment",
        balanceDeltaPaisa: -input.amountPaisa,
        referenceType: "supplier_payment",
        referenceId: input.paymentId,
        note: input.note?.trim() || null,
        businessDate,
        deviceId,
        createdAt: nowIso,
      };
      await database.supplierLedger.add(ledger);
      await database.cashLedger.add({
        id: newId("cash"),
        type: "supplier_payment",
        amountPaisa: -input.amountPaisa,
        referenceType: "supplier_payment",
        referenceId: input.paymentId,
        note: `বাকি পরিশোধ: ${supplier.name}`,
        deviceId,
        createdAt: nowIso,
        businessDate,
      });
      await database.suppliers.put({ ...supplier, updatedAt: nowIso });
      await recordEvent(database, {
        deviceId,
        type: "supplier_payment",
        entityType: "supplier",
        entityId: supplier.id,
        payload: {
          amountPaisa: input.amountPaisa,
          balanceAfterPaisa: result.plan.balanceAfterPaisa,
          businessDate,
        },
      });
      return {
        ledger,
        balanceAfterPaisa: result.plan.balanceAfterPaisa,
        alreadyExisted: false,
      };
    },
  );
}

export interface SupplierHistoryEntry {
  id: string;
  createdAt: string;
  labelBangla: string;
  amountPaisa: number;
  balanceDeltaPaisa: number;
  memoPhotoDataUrl?: string | null;
}

export async function listSupplierHistory(
  supplierId: string,
  limit = 30,
  database: DispensaryDb = db,
): Promise<SupplierHistoryEntry[]> {
  const [purchases, ledger, returns] = await Promise.all([
    database.purchases.where("supplierId").equals(supplierId).toArray(),
    database.supplierLedger.where("supplierId").equals(supplierId).toArray(),
    database.supplierReturns.where("supplierId").equals(supplierId).toArray(),
  ]);
  const entries: SupplierHistoryEntry[] = [];
  for (const purchase of purchases) {
    entries.push({
      id: `purchase-${purchase.id}`,
      createdAt: purchase.createdAt,
      labelBangla:
        (purchase.sourceType === "sr_delivery" ? tr("SR কেনা") : tr("নিজে কেনা")) +
        (purchase.status === "pending_entry" ? tr(" (এন্ট্রি বাকি)") : "") +
        (purchase.totalBillPaisa === 0 && purchase.status === "completed"
          ? tr(" (ফ্রি/স্যাম্পল)")
          : "") +
        (purchase.invoiceNumber
          ? tr(` · মেমো ${purchase.invoiceNumber}`)
          : tr(" · মেমো নাই")),
      amountPaisa: purchase.totalBillPaisa,
      balanceDeltaPaisa: purchase.duePaisa,
      memoPhotoDataUrl: purchase.memoPhotoDataUrl,
    });
  }
  for (const entry of ledger.filter((e) => e.type === "payment")) {
    entries.push({
      id: entry.id,
      createdAt: entry.createdAt,
      labelBangla: tr("বাকি পরিশোধ") + (entry.note ? ` · ${entry.note}` : ""),
      amountPaisa: -entry.balanceDeltaPaisa,
      balanceDeltaPaisa: entry.balanceDeltaPaisa,
    });
  }
  for (const ret of returns) {
    entries.push({
      id: ret.id,
      createdAt: ret.createdAt,
      labelBangla:
        tr("সরবরাহকারীকে ফেরত") +
        (ret.settlement === "cash_refund" ? tr(" · নগদ ফেরত পেয়েছি") : tr(" · বাকি কমেছে")),
      amountPaisa: ret.valuePaisa,
      balanceDeltaPaisa: ret.settlement === "due_reduction" ? -ret.valuePaisa : 0,
    });
  }
  return entries
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function addShoppingListItem(
  productId: string,
  targetQuantityBaseUnits: number,
  database: DispensaryDb = db,
): Promise<ShoppingListItemRecord> {
  if (
    !Number.isInteger(targetQuantityBaseUnits) ||
    targetQuantityBaseUnits <= 0
  ) {
    throw new PurchaseError("INVALID_QUANTITY", "পরিমাণ সঠিক নয়");
  }
  const nowIso = new Date().toISOString();
  const open = await database.shoppingListItems
    .where("productId")
    .equals(productId)
    .toArray();
  const existing = open.find((i) => i.status === "open");
  if (existing) {
    const updated = { ...existing, targetQuantityBaseUnits, updatedAt: nowIso };
    await database.shoppingListItems.put(updated);
    await recordEvent(database, {
      type: "shopping_list_changed",
      entityType: "shoppingListItem",
      entityId: updated.id,
      payload: { productId, targetQuantityBaseUnits },
    });
    return updated;
  }
  const record: ShoppingListItemRecord = {
    id: newId("shopping"),
    productId,
    targetQuantityBaseUnits,
    note: null,
    status: "open",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await database.shoppingListItems.add(record);
  await recordEvent(database, {
    type: "shopping_list_changed",
    entityType: "shoppingListItem",
    entityId: record.id,
    payload: { productId, targetQuantityBaseUnits },
  });
  return record;
}

export async function setShoppingListItemStatus(
  id: string,
  status: ShoppingListItemRecord["status"],
  database: DispensaryDb = db,
): Promise<void> {
  const item = await database.shoppingListItems.get(id);
  if (item) {
    await database.shoppingListItems.put({
      ...item,
      status,
      updatedAt: new Date().toISOString(),
    });
    await recordEvent(database, {
      type: "shopping_list_changed",
      entityType: "shoppingListItem",
      entityId: id,
      payload: { status },
    });
  }
}

export async function listShoppingList(
  database: DispensaryDb = db,
): Promise<ShoppingListEntry[]> {
  const [products, batches, manual, purchaseItems] = await Promise.all([
    database.products.toArray(),
    database.batches.toArray(),
    database.shoppingListItems.where("status").equals("open").toArray(),
    database.purchaseItems.toArray(),
  ]);
  const lastCost = new Map<string, number>();
  const sortedBatches = [...batches].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  for (const batch of sortedBatches) {
    if (batch.costPerBaseUnitPaisa != null) {
      lastCost.set(batch.productId, batch.costPerBaseUnitPaisa);
    }
  }
  void purchaseItems;
  return buildShoppingList(products, batches, manual, lastCost);
}

/** Product ids from recent purchases, most recent first (one-tap chips). */
export async function getRecentPurchaseProductIds(
  limit = 8,
  database: DispensaryDb = db,
): Promise<string[]> {
  const purchases = await database.purchases
    .where("status")
    .equals("completed")
    .toArray();
  purchases.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const seen: string[] = [];
  for (const purchase of purchases.slice(0, 30)) {
    const items = await database.purchaseItems
      .where("purchaseId")
      .equals(purchase.id)
      .toArray();
    for (const item of items) {
      if (!seen.includes(item.productId)) seen.push(item.productId);
      if (seen.length >= limit) return seen;
    }
  }
  return seen;
}

export interface SupplierEditInput {
  name: string;
  phone: string;
  company: string;
  /** Corrected opening due (before app use). Ledger entries stay as-is. */
  openingDuePaisa: number;
}

/** Fix a supplier's name/phone/company or a wrong opening due. */
export async function editSupplier(
  supplierId: string,
  input: SupplierEditInput,
  database: DispensaryDb = db,
): Promise<SupplierRecord> {
  if (!input.name.trim()) throw new PurchaseError("SUPPLIER_NAME_REQUIRED", "সরবরাহকারীর নাম দিন");
  if (!Number.isInteger(input.openingDuePaisa) || input.openingDuePaisa < 0) {
    throw new PurchaseError("INVALID_OPENING_DUE", "শুরুর বাকি ঠিক নয়");
  }
  const supplier = await database.suppliers.get(supplierId);
  if (!supplier) throw new PurchaseError("SUPPLIER_NOT_FOUND", "সরবরাহকারী পাওয়া যায়নি");
  const updated: SupplierRecord = {
    ...supplier,
    name: input.name.trim(),
    phone: input.phone.trim() || null,
    company: input.company.trim() || null,
    openingDuePaisa: input.openingDuePaisa,
    updatedAt: new Date().toISOString(),
  };
  await database.suppliers.put(updated);
  await recordEvent(database, {
    type: "supplier_edited",
    entityType: "supplier",
    entityId: updated.id,
    payload: { name: updated.name, openingDuePaisa: updated.openingDuePaisa },
  });
  return updated;
}

/** Add a supplier with phone + opening due (pilot day-1 setup). */
export async function addSupplierWithDetails(
  input: SupplierEditInput,
  database: DispensaryDb = db,
): Promise<SupplierRecord> {
  if (!input.name.trim()) throw new PurchaseError("SUPPLIER_NAME_REQUIRED", "সরবরাহকারীর নাম দিন");
  if (!Number.isInteger(input.openingDuePaisa) || input.openingDuePaisa < 0) {
    throw new PurchaseError("INVALID_OPENING_DUE", "শুরুর বাকি ঠিক নয়");
  }
  const all = await database.suppliers.toArray();
  const duplicate = all.some(
    (s) => s.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
  );
  if (duplicate) throw new PurchaseError("SUPPLIER_EXISTS", "একই নামের সরবরাহকারী আগেই আছে");
  const nowIso = new Date().toISOString();
  const supplier: SupplierRecord = {
    id: newId("supplier"),
    name: input.name.trim(),
    phone: input.phone.trim() || null,
    company: input.company.trim() || null,
    openingDuePaisa: input.openingDuePaisa,
    isDemo: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await database.suppliers.add(supplier);
  return supplier;
}

// ---------------------------------------------------------------------------
// Phase 8: supplier return + memo photo
// ---------------------------------------------------------------------------

import {
  planSupplierReturn,
  RETURN_REASON_LABELS,
  type SupplierReturnReason,
  type SupplierReturnSettlement,
} from "../domain/supplierReturn";
import type { SupplierReturnRecord } from "./database";

export interface SupplierReturnInput {
  /** Client-generated id; same id twice records one return. */
  returnId: string;
  supplierId: string;
  batchId: string;
  quantityBaseUnits: number;
  settlement: SupplierReturnSettlement;
  reason: SupplierReturnReason;
  /** Supplier agreed a different value than batch cost (optional). */
  valueOverridePaisa?: number | null;
  note?: string | null;
  asOfDate?: Date;
}

export async function recordSupplierReturn(
  input: SupplierReturnInput,
  database: DispensaryDb = db,
): Promise<{
  record: SupplierReturnRecord;
  balanceAfterPaisa: number;
  alreadyExisted: boolean;
}> {
  const deviceId = await getDeviceId(database);
  const now = input.asOfDate ?? new Date();
  const nowIso = now.toISOString();
  const businessDate = businessDateOf(now);
  return database.transaction(
    "rw",
    [
      database.suppliers,
      database.batches,
      database.products,
      database.stockMovements,
      database.supplierLedger,
      database.cashLedger,
      database.supplierReturns,
      database.events,
    ],
    async () => {
      const existing = await database.supplierReturns.get(input.returnId);
      if (existing) {
        const balances = await listSupplierBalances(database);
        return {
          record: existing,
          balanceAfterPaisa:
            balances.find((b) => b.supplierId === existing.supplierId)
              ?.balancePaisa ?? 0,
          alreadyExisted: true,
        };
      }
      const supplier = await database.suppliers.get(input.supplierId);
      if (!supplier)
        throw new PurchaseError("SUPPLIER_NOT_FOUND", "সরবরাহকারী পাওয়া যায়নি");
      const batch = await database.batches.get(input.batchId);
      if (!batch)
        throw new PurchaseError("BATCH_NOT_FOUND", "ব্যাচ পাওয়া যায়নি");
      if (batch.supplierId !== supplier.id) {
        // Opening/self-purchased stock (supplierId null) was never bought
        // from this supplier, so it can never be credited back to them.
        throw new PurchaseError(
          "SUPPLIER_MISMATCH",
          "এই ব্যাচ অন্য সরবরাহকারীর কাছ থেকে কেনা",
        );
      }
      const result = planSupplierReturn(
        batch,
        input.quantityBaseUnits,
        input.settlement,
        input.valueOverridePaisa ?? null,
      );
      if (!result.ok)
        throw new PurchaseError(result.reason, result.messageBangla);
      const plan = result.plan;
      const product = await database.products.get(batch.productId);

      await database.batches.put({
        ...batch,
        quantityBaseUnits: plan.remainingQuantityBaseUnits,
        looseQuantityBaseUnits: plan.remainingLooseBaseUnits,
        totalCostRemainingPaisa: plan.remainingCostPaisa,
        status:
          plan.remainingQuantityBaseUnits === 0 ? "returned" : batch.status,
        updatedAt: nowIso,
      });
      const record: SupplierReturnRecord = {
        id: input.returnId,
        supplierId: supplier.id,
        productId: batch.productId,
        batchId: batch.id,
        quantityBaseUnits: plan.quantityBaseUnits,
        looseQuantityBaseUnits: plan.looseReturned,
        valuePaisa: plan.valuePaisa,
        settlement: input.settlement,
        reason: input.reason,
        note: input.note?.trim() || null,
        businessDate,
        deviceId,
        createdAt: nowIso,
      };
      await database.supplierReturns.add(record);
      await database.stockMovements.add({
        id: newId("movement"),
        productId: batch.productId,
        batchId: batch.id,
        movementType: "purchase_return",
        quantityChangeBaseUnits: -plan.quantityBaseUnits,
        looseQuantityChange: -plan.looseReturned,
        referenceType: "supplier_return",
        referenceId: record.id,
        reason: RETURN_REASON_LABELS[input.reason],
        deviceId,
        createdAt: nowIso,
      });
      if (plan.dueReductionPaisa > 0) {
        await database.supplierLedger.add({
          id: newId("supplier-ledger"),
          supplierId: supplier.id,
          type: "return",
          balanceDeltaPaisa: -plan.dueReductionPaisa,
          referenceType: "supplier_return",
          referenceId: record.id,
          note: `ফেরত: ${product?.brandName ?? ""} ${RETURN_REASON_LABELS[input.reason]}`,
          businessDate,
          deviceId,
          createdAt: nowIso,
        });
      }
      if (plan.cashRefundPaisa > 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "supplier_cash_return",
          amountPaisa: plan.cashRefundPaisa,
          referenceType: "supplier_return",
          referenceId: record.id,
          note: `ফেরতের টাকা: ${supplier.name}`,
          deviceId,
          createdAt: nowIso,
          businessDate,
        });
      }
      await database.suppliers.put({ ...supplier, updatedAt: nowIso });
      const balances = await listSupplierBalances(database);
      const balanceAfterPaisa =
        balances.find((b) => b.supplierId === supplier.id)?.balancePaisa ?? 0;
      await recordEvent(database, {
        deviceId,
        type: "supplier_return",
        entityType: "supplierReturn",
        entityId: record.id,
        payload: {
          supplierId: supplier.id,
          productId: batch.productId,
          quantityBaseUnits: plan.quantityBaseUnits,
          valuePaisa: plan.valuePaisa,
          settlement: input.settlement,
          reason: input.reason,
          balanceAfterPaisa,
          businessDate,
        },
      });
      return { record, balanceAfterPaisa, alreadyExisted: false };
    },
  );
}

/** Batches that can go back to this supplier: only batches bought from them. */
export async function listReturnableBatches(
  supplierId: string,
  database: DispensaryDb = db,
): Promise<{ batch: Batch; productName: string; piecesPerStrip: number }[]> {
  const [batches, products] = await Promise.all([
    database.batches.toArray(),
    database.products.toArray(),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));
  return batches
    .filter(
      (b) =>
        b.quantityBaseUnits > 0 &&
        b.supplierId === supplierId &&
        b.status !== "finished" &&
        b.status !== "returned",
    )
    .sort((a, b) => a.expiryYearMonth.localeCompare(b.expiryYearMonth))
    .map((batch) => {
      const product = byId.get(batch.productId);
      return {
        batch,
        productName: product
          ? `${product.brandName} ${product.strength}`.trim()
          : "ওষুধ",
        piecesPerStrip: product?.piecesPerStrip ?? 1,
      };
    });
}

/** Attach/replace/remove a memo photo on an existing purchase. */
export async function setPurchaseMemoPhoto(
  purchaseId: string,
  memoPhotoDataUrl: string | null,
  database: DispensaryDb = db,
): Promise<PurchaseRecord> {
  if (
    memoPhotoDataUrl != null &&
    !memoPhotoDataUrl.startsWith("data:image/")
  ) {
    throw new PurchaseError("INVALID_PHOTO", "ছবি ঠিক নয় — আবার তুলুন");
  }
  const purchase = await database.purchases.get(purchaseId);
  if (!purchase)
    throw new PurchaseError("PURCHASE_NOT_FOUND", "কেনা পাওয়া যায়নি");
  const updated = {
    ...purchase,
    memoPhotoDataUrl,
    updatedAt: new Date().toISOString(),
  };
  await database.purchases.put(updated);
  await recordEvent(database, {
    type: memoPhotoDataUrl ? "memo_photo_attached" : "memo_photo_removed",
    entityType: "purchase",
    entityId: purchaseId,
    payload: { hasMemoPhoto: Boolean(memoPhotoDataUrl) },
  });
  return updated;
}
