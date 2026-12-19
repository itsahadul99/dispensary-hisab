import Dexie, { type EntityTable } from "dexie";
import { activeDbName } from "../platform/shopRegistry";
import type { Batch, CashLedgerEvent, Product } from "../domain/types";
import type { SyncEventRecord } from "../sync/eventLedger";

export type { SyncEventRecord };

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string | null;
  company: string | null;
  openingDuePaisa: number;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface StockMovementRecord {
  id: string;
  productId: string;
  batchId: string | null;
  movementType: string;
  quantityChangeBaseUnits: number;
  looseQuantityChange: number;
  referenceType: string;
  referenceId: string | null;
  reason: string | null;
  deviceId: string;
  createdAt: string;
  isDemo?: boolean;
}
export interface SaleRecord {
  id: string;
  businessDate: string;
  subtotalPaisa: number;
  discountPaisa: number;
  roundingAdjustmentPaisa: number;
  totalPaisa: number;
  cashReceivedPaisa: number;
  changePaisa: number;
  bakiPaisa: number;
  bakiName: string | null;
  prescriptionReference: string | null;
  status: "completed" | "cancelled" | "held";
  /** Running number for the day on this device (1, 2, 3…). Older sales lack it. */
  receiptNo?: number;
  stockMismatch: boolean;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
}
export interface SaleItemRecord {
  id: string;
  saleId: string;
  productId: string;
  batchId: string | null;
  productNameSnapshot: string;
  quantityBaseUnits: number;
  soldAs: string;
  unitPricePaisa: number;
  lineTotalPaisa: number;
  costTotalPaisa: number | null;
}
export interface PurchaseRecord {
  id: string;
  sourceType: "sr_delivery" | "self_purchase";
  supplierId: string | null;
  invoiceNumber: string | null;
  memoPhotoDataUrl: string | null;
  totalBillPaisa: number;
  cashPaidPaisa: number;
  duePaisa: number;
  transportExpensePaisa: number;
  status: "completed" | "pending_entry" | "cancelled";
  businessDate: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
}
export interface PurchaseItemRecord {
  id: string;
  purchaseId: string;
  productId: string;
  batchId: string | null;
  quantityBaseUnits: number;
  freeQuantityBaseUnits: number;
  lineTotalCostPaisa: number;
  expiryYearMonth: string;
  batchNumber: string | null;
}
export interface SupplierLedgerRecord {
  id: string;
  supplierId: string;
  type: "purchase_due" | "payment" | "adjustment" | "return";
  /** Signed change to supplier balance: purchase due +, payment -, adjustment ±. */
  balanceDeltaPaisa: number;
  referenceType: string;
  referenceId: string | null;
  note: string | null;
  businessDate: string;
  deviceId: string;
  createdAt: string;
}
export interface SupplierReturnRecord {
  id: string;
  supplierId: string;
  productId: string;
  batchId: string;
  quantityBaseUnits: number;
  looseQuantityBaseUnits: number;
  valuePaisa: number;
  settlement: "due_reduction" | "cash_refund";
  reason: string;
  note: string | null;
  businessDate: string;
  deviceId: string;
  createdAt: string;
}
export interface SaleReturnRecord {
  id: string;
  saleId: string;
  saleItemId: string;
  productId: string;
  batchId: string | null;
  productNameSnapshot: string;
  quantityBaseUnits: number;
  form: "sealed" | "loose";
  condition: "good" | "damaged" | "expired";
  /** True when the goods went back into sellable batch stock. */
  restocked: boolean;
  refundPaisa: number;
  costPaisa: number;
  note: string | null;
  businessDate: string;
  deviceId: string;
  createdAt: string;
}
export interface ShoppingListItemRecord {
  id: string;
  productId: string;
  targetQuantityBaseUnits: number;
  note: string | null;
  status: "open" | "bought" | "dismissed";
  createdAt: string;
  updatedAt: string;
}
export interface MetaRecord {
  key: string;
  value: string;
  updatedAt: string;
}
export interface DayCloseRecord {
  id: string;
  businessDate: string;
  expectedPaisa: number;
  countedPaisa: number;
  differencePaisa: number;
  reason: string | null;
  noteCountsJson: string | null;
  summaryJson: string;
  nextOpeningPaisa: number;
  status: "closed";
  deviceId: string;
  createdAt: string;
}
export interface HeldBillRecord {
  id: string;
  itemsJson: string;
  discountJson: string | null;
  roundingMode: string;
  totalPaisa: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface AntibioticRegisterRecord {
  id: string;
  /** Absent on older rows = antibiotic. */
  kind?: "antibiotic" | "controlled";
  saleId: string;
  productId: string;
  productNameSnapshot: string;
  strength: string;
  quantityBaseUnits: number;
  prescriptionReference: string | null;
  totalPaisa: number;
  businessDate: string;
  status: "active" | "cancelled";
  createdAt: string;
}

export class DispensaryDb extends Dexie {
  products!: EntityTable<Product, "id">;
  batches!: EntityTable<Batch, "id">;
  stockMovements!: EntityTable<StockMovementRecord, "id">;
  sales!: EntityTable<SaleRecord, "id">;
  saleItems!: EntityTable<SaleItemRecord, "id">;
  purchases!: EntityTable<PurchaseRecord, "id">;
  purchaseItems!: EntityTable<PurchaseItemRecord, "id">;
  suppliers!: EntityTable<SupplierRecord, "id">;
  cashLedger!: EntityTable<CashLedgerEvent, "id">;
  meta!: EntityTable<MetaRecord, "key">;
  heldBills!: EntityTable<HeldBillRecord, "id">;
  antibioticRegister!: EntityTable<AntibioticRegisterRecord, "id">;
  supplierLedger!: EntityTable<SupplierLedgerRecord, "id">;
  shoppingListItems!: EntityTable<ShoppingListItemRecord, "id">;
  dayCloses!: EntityTable<DayCloseRecord, "id">;
  events!: EntityTable<SyncEventRecord, "id">;
  supplierReturns!: EntityTable<SupplierReturnRecord, "id">;
  saleReturns!: EntityTable<SaleReturnRecord, "id">;

  constructor(name = "dispensary-hisab") {
    super(name);
    this.version(1).stores({
      products: "id, brandName, genericName, company, isActive, isDemo",
      batches: "id, productId, supplierId, expiryYearMonth, status, isDemo",
      stockMovements:
        "id, productId, batchId, movementType, referenceId, createdAt",
      sales: "id, businessDate, status, createdAt",
      saleItems: "id, saleId, productId, batchId",
      purchases: "id, supplierId, sourceType, status, businessDate, createdAt",
      purchaseItems: "id, purchaseId, productId, batchId",
      suppliers: "id, name, isDemo",
      cashLedger: "id, type, businessDate, referenceId, createdAt",
      meta: "key",
    });
    // Phase 3: held bills (restored after refresh/reopen) + antibiotic register.
    this.version(2).stores({
      heldBills: "id, createdAt",
      antibioticRegister:
        "id, saleId, productId, businessDate, status, createdAt",
    });
    // Phase 4: supplier due ledger + manual shopping-list items.
    this.version(3).stores({
      supplierLedger:
        "id, supplierId, type, referenceId, businessDate, createdAt",
      shoppingListItems: "id, productId, status, createdAt",
    });
    // Phase 5: day-close reports (closed day is never silently edited).
    this.version(4).stores({
      dayCloses: "id, businessDate, createdAt",
    });
    // Phase 7: append-only sync event ledger (device_id + sync status).
    // Existing tables are untouched; backfill runs once from eventService.
    this.version(5).stores({
      events: "id, deviceId, type, entityType, entityId, syncStatus, createdAt",
    });
    // Phase 8: supplier returns (stock back to supplier, due/cash adjusted).
    this.version(6).stores({
      supplierReturns: "id, supplierId, productId, batchId, businessDate, createdAt",
    });
    // Customer returns (sealed / loose / damaged / expired) with cash refund.
    this.version(7).stores({
      saleReturns: "id, saleId, saleItemId, productId, businessDate, createdAt",
    });
  }
}

/**
 * The open shop's database. Each shop has its own database (see
 * platform/shopRegistry); switching shops reloads the app so this
 * singleton always points at the active shop. The first shop keeps the
 * original "dispensary-hisab" name, so existing data is untouched.
 */
export const db = new DispensaryDb(activeDbName());

/** Fired when another tab upgraded the database layout; this tab must reload. */
export const DB_OUTDATED_EVENT = "hisab:db-outdated";
if (typeof window !== "undefined") {
  // Dexie closes this connection itself (so the other tab's upgrade can
  // finish); we just tell the shopkeeper instead of failing silently.
  db.on("versionchange", () => {
    window.dispatchEvent(new CustomEvent(DB_OUTDATED_EVENT));
  });
}

export function newId(prefix = "id"): string {
  const c = globalThis.crypto;
  if (c && "randomUUID" in c) return `${prefix}-${c.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getDeviceId(
  database: DispensaryDb = db,
): Promise<string> {
  const existing = await database.meta.get("deviceId");
  if (existing) return existing.value;
  const id = newId("device");
  await database.meta.put({
    key: "deviceId",
    value: id,
    updatedAt: new Date().toISOString(),
  });
  return id;
}
