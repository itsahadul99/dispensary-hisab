import { evaluateExpiry, isValidExpiryYearMonth, summarizeProductStock } from "./expiry";
import { assertIntegerPaisa } from "./money";
import { calculatePurchaseLineCost } from "./supplierDue";
import type { Batch, Product, PurchaseUnit } from "./types";
import { convertPurchaseUnitToBaseUnits } from "./units";

export type PurchaseSourceType = "sr_delivery" | "self_purchase";

export interface PurchaseLineInput {
  productId: string;
  quantity: number;
  unit: PurchaseUnit;
  freeQuantity?: number;
  freeUnit?: PurchaseUnit;
  lineTotalCostPaisa: number;
  /** Required, YYYY-MM. Never invented. */
  expiryYearMonth: string;
  batchNumber?: string | null;
  mrpPerStripPaisa?: number | null;
}

export interface PurchasePlanOptions {
  sourceType: PurchaseSourceType;
  /** Null allowed only when due is exactly 0 (fully cash, no advance). */
  supplierId: string | null;
  /** Defaults to the sum of line costs. Quick-receive pending entry passes it explicitly. */
  totalBillPaisa?: number | null;
  cashPaidPaisa: number;
  transportExpensePaisa?: number;
  invoiceNumber?: string | null;
  /** SR rush case: bill/cash/due recorded now, stock only when lines are entered later. */
  pendingEntry?: boolean;
  asOfDate?: Date;
}

export interface PlannedPurchaseItem {
  productId: string;
  productNameSnapshot: string;
  paidBaseUnits: number;
  freeBaseUnits: number;
  totalBaseUnits: number;
  /** Pieces bought loose (unit = piece/base unit) stay loose; strip/box stay sealed. */
  looseBaseUnits: number;
  lineTotalCostPaisa: number;
  costPerBaseUnitPaisa: number;
  effectiveCostPerStripPaisa: number | null;
  isFreeSample: boolean;
  expiryYearMonth: string;
  batchNumber: string | null;
  mrpPerStripPaisa: number | null;
  mrpPerBaseUnitPaisa: number;
  nearExpiryWarning: boolean;
}

export interface PurchasePlan {
  sourceType: PurchaseSourceType;
  supplierId: string | null;
  status: "completed" | "pending_entry";
  items: PlannedPurchaseItem[];
  lineCostTotalPaisa: number;
  totalBillPaisa: number;
  cashPaidPaisa: number;
  /** Positive = due owed to supplier. Negative = advance paid to supplier. */
  duePaisa: number;
  transportExpensePaisa: number;
  /** Signed change to expected drawer cash: -(cash paid + transport). */
  drawerCashChangePaisa: number;
  /** Signed change to supplier balance (same as duePaisa for a new purchase). */
  supplierBalanceChangePaisa: number;
  totalStockBaseUnitsAdded: number;
  warningsBangla: string[];
}

export type PurchasePlanResult =
  | { ok: true; plan: PurchasePlan }
  | { ok: false; reason: string; messageBangla: string };

function fail(reason: string, messageBangla: string): PurchasePlanResult {
  return { ok: false, reason, messageBangla };
}

function looseForUnit(
  quantity: number,
  unit: PurchaseUnit,
  product: Product,
): number {
  if (product.piecesPerStrip <= 1) return 0;
  // Only loose pieces are loose; sealed strip/box and whole base units are not.
  return unit === "piece" ? quantity : 0;
}

/**
 * Pure purchase planning (Phase 4). Validates every line, computes bonus-aware
 * cost, due and drawer effect. Persistence lives in db/purchaseService.ts.
 */
export function planPurchase(
  products: readonly Product[],
  lines: readonly PurchaseLineInput[],
  options: PurchasePlanOptions,
): PurchasePlanResult {
  const asOf = options.asOfDate ?? new Date();
  const pending = Boolean(options.pendingEntry);
  const cashPaidPaisa = options.cashPaidPaisa;
  const transportExpensePaisa = options.transportExpensePaisa ?? 0;

  for (const [label, value] of [
    ["cashPaidPaisa", cashPaidPaisa],
    ["transportExpensePaisa", transportExpensePaisa],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) {
      return fail("INVALID_AMOUNT", "টাকার পরিমাণ সঠিক নয়");
    }
    void label;
  }
  if (
    options.totalBillPaisa != null &&
    (!Number.isInteger(options.totalBillPaisa) || options.totalBillPaisa < 0)
  ) {
    return fail("INVALID_AMOUNT", "মোট বিল সঠিক নয়");
  }

  if (!pending && lines.length === 0) {
    return fail("EMPTY_PURCHASE", "অন্তত একটি ওষুধ যোগ করুন");
  }
  if (pending && lines.length > 0) {
    return fail("PENDING_WITH_LINES", "লাইন থাকলে সরাসরি সেভ করুন");
  }

  const byId = new Map(products.map((p) => [p.id, p]));
  const items: PlannedPurchaseItem[] = [];
  const warnings: string[] = [];

  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) return fail("PRODUCT_NOT_FOUND", "ওষুধ পাওয়া যায়নি");
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      return fail("INVALID_QUANTITY", `${product.brandName}: পরিমাণ সঠিক নয়`);
    }
    const freeQuantity = line.freeQuantity ?? 0;
    if (!Number.isInteger(freeQuantity) || freeQuantity < 0) {
      return fail(
        "INVALID_QUANTITY",
        `${product.brandName}: বোনাস পরিমাণ সঠিক নয়`,
      );
    }
    if (
      !Number.isInteger(line.lineTotalCostPaisa) ||
      line.lineTotalCostPaisa < 0
    ) {
      return fail("INVALID_COST", `${product.brandName}: ক্রয়মূল্য সঠিক নয়`);
    }
    const expiry = (line.expiryYearMonth ?? "").trim();
    if (!expiry) {
      // Acceptance 22: expiry missing blocks save; never invent expiry.
      return fail(
        "EXPIRY_REQUIRED",
        `${product.brandName}: মেয়াদ (মাস/বছর) দিন`,
      );
    }
    if (!isValidExpiryYearMonth(expiry)) {
      return fail(
        "EXPIRY_INVALID",
        `${product.brandName}: মেয়াদ YYYY-MM আকারে দিন`,
      );
    }
    const expiryEval = evaluateExpiry(expiry, asOf);
    if (expiryEval.severity === "expired") {
      return fail(
        "EXPIRY_PAST",
        `${product.brandName}: মেয়াদ শেষ ওষুধ স্টকে ঢুকবে না`,
      );
    }
    const nearExpiryWarning = expiryEval.daysRemaining <= 30;
    if (nearExpiryWarning) warnings.push(`${product.brandName}: মেয়াদ খুব কাছে`);

    const pack = {
      baseUnit: product.baseUnit,
      piecesPerStrip: product.piecesPerStrip,
      stripsPerBox: product.stripsPerBox,
    };
    let cost;
    try {
      cost = calculatePurchaseLineCost({
        pack,
        paidQuantity: line.quantity,
        paidUnit: line.unit,
        freeQuantity,
        freeUnit: line.freeUnit ?? line.unit,
        lineTotalCostPaisa: line.lineTotalCostPaisa,
      });
    } catch {
      return fail("INVALID_LINE", `${product.brandName}: লাইন সঠিক নয়`);
    }
    const looseBaseUnits = Math.min(
      cost.totalBaseUnits,
      looseForUnit(line.quantity, line.unit, product) +
        looseForUnit(freeQuantity, line.freeUnit ?? line.unit, product),
    );
    items.push({
      productId: product.id,
      productNameSnapshot: `${product.brandName} ${product.strength}`.trim(),
      paidBaseUnits: cost.paidBaseUnits,
      freeBaseUnits: cost.freeBaseUnits,
      totalBaseUnits: cost.totalBaseUnits,
      looseBaseUnits,
      lineTotalCostPaisa: line.lineTotalCostPaisa,
      costPerBaseUnitPaisa: cost.costPerBaseUnitPaisa,
      effectiveCostPerStripPaisa: cost.effectiveCostPerStripPaisa,
      isFreeSample: cost.isFreeSample,
      expiryYearMonth: expiry,
      batchNumber: line.batchNumber?.trim() || null,
      mrpPerStripPaisa:
        line.mrpPerStripPaisa ?? product.defaultMrpPerStripPaisa,
      mrpPerBaseUnitPaisa: product.defaultMrpPerBaseUnitPaisa,
      nearExpiryWarning,
    });
  }

  const lineCostTotalPaisa = items.reduce(
    (s, i) => s + i.lineTotalCostPaisa,
    0,
  );
  const totalBillPaisa = options.totalBillPaisa ?? lineCostTotalPaisa;
  if (pending && options.totalBillPaisa == null) {
    return fail("BILL_REQUIRED", "মোট বিল দিন");
  }
  if (!pending && totalBillPaisa !== lineCostTotalPaisa) {
    warnings.push("মোট বিল আর লাইনের যোগফল মিলছে না");
  }

  const duePaisa = totalBillPaisa - cashPaidPaisa;
  if (duePaisa !== 0 && !options.supplierId) {
    // Acceptance 19. Advance (negative due) also needs a supplier to track against.
    return fail(
      "SUPPLIER_REQUIRED_FOR_DUE",
      duePaisa > 0
        ? "বাকি থাকলে সরবরাহকারী নির্বাচন করুন"
        : "অগ্রিম দিলে সরবরাহকারী নির্বাচন করুন",
    );
  }
  if (!options.supplierId) warnings.push("সরবরাহকারী ছাড়া কেনা হচ্ছে");
  if (!options.invoiceNumber?.trim()) warnings.push("মেমো নম্বর নাই");
  if (items.some((i) => i.lineTotalCostPaisa === 0))
    warnings.push("কোনো ওষুধের দাম ০ — ফ্রি/স্যাম্পল কিনা নিশ্চিত করুন");

  return {
    ok: true,
    plan: {
      sourceType: options.sourceType,
      supplierId: options.supplierId,
      status: pending ? "pending_entry" : "completed",
      items,
      lineCostTotalPaisa,
      totalBillPaisa,
      cashPaidPaisa,
      duePaisa,
      transportExpensePaisa,
      drawerCashChangePaisa: -(cashPaidPaisa + transportExpensePaisa),
      supplierBalanceChangePaisa: duePaisa,
      totalStockBaseUnitsAdded: pending
        ? 0
        : items.reduce((s, i) => s + i.totalBaseUnits, 0),
      warningsBangla: warnings,
    },
  };
}

export interface SupplierPaymentPlan {
  supplierId: string;
  amountPaisa: number;
  balanceBeforePaisa: number;
  balanceAfterPaisa: number;
  /** Signed drawer change: paying supplier cash reduces expected drawer cash. */
  drawerCashChangePaisa: number;
  isAdvance: boolean;
}

export type SupplierPaymentResult =
  | { ok: true; plan: SupplierPaymentPlan }
  | { ok: false; reason: string; messageBangla: string };

/** Later (partial) cash payment against supplier due. Acceptance 18. */
export function planSupplierPayment(
  supplierId: string | null,
  balanceBeforePaisa: number,
  amountPaisa: number,
): SupplierPaymentResult {
  if (!supplierId)
    return {
      ok: false,
      reason: "SUPPLIER_REQUIRED",
      messageBangla: "সরবরাহকারী নির্বাচন করুন",
    };
  if (!Number.isInteger(amountPaisa) || amountPaisa <= 0) {
    return {
      ok: false,
      reason: "INVALID_AMOUNT",
      messageBangla: "টাকার পরিমাণ সঠিক নয়",
    };
  }
  assertIntegerPaisa(balanceBeforePaisa, "balanceBeforePaisa");
  const balanceAfterPaisa = balanceBeforePaisa - amountPaisa;
  return {
    ok: true,
    plan: {
      supplierId,
      amountPaisa,
      balanceBeforePaisa,
      balanceAfterPaisa,
      drawerCashChangePaisa: -amountPaisa,
      isAdvance: balanceAfterPaisa < 0,
    },
  };
}

export interface SupplierBalanceRow {
  supplierId: string;
  name: string;
  phone: string | null;
  company: string | null;
  openingDuePaisa: number;
  balancePaisa: number;
  oldestDueAt: string | null;
  lastActivityAt: string | null;
}

export interface SupplierLedgerDelta {
  supplierId: string;
  /** Signed change to supplier balance: purchase due +, payment -, adjustment ±. */
  balanceDeltaPaisa: number;
  createdAt: string;
}

/**
 * Balance per supplier = opening due + ledger deltas.
 * Sorted: due owed first, oldest due first, then highest amount (spec 10.5).
 */
export function calculateSupplierBalances(
  suppliers: readonly {
    id: string;
    name: string;
    phone?: string | null;
    company?: string | null;
    openingDuePaisa: number;
  }[],
  ledger: readonly SupplierLedgerDelta[],
): SupplierBalanceRow[] {
  const rows = suppliers.map((supplier) => {
    const own = ledger.filter((e) => e.supplierId === supplier.id);
    const balancePaisa =
      supplier.openingDuePaisa +
      own.reduce((s, e) => s + e.balanceDeltaPaisa, 0);
    const positive = own.filter((e) => e.balanceDeltaPaisa > 0);
    const oldestDueAt = positive.length
      ? positive.map((e) => e.createdAt).sort()[0]
      : supplier.openingDuePaisa > 0
        ? ""
        : null;
    const lastActivityAt = own.length
      ? (own
          .map((e) => e.createdAt)
          .sort()
          .at(-1) ?? null)
      : null;
    return {
      supplierId: supplier.id,
      name: supplier.name,
      phone: supplier.phone ?? null,
      company: supplier.company ?? null,
      openingDuePaisa: supplier.openingDuePaisa,
      balancePaisa,
      oldestDueAt,
      lastActivityAt,
    };
  });
  return rows.sort((a, b) => {
    const aDue = a.balancePaisa > 0 ? 0 : 1;
    const bDue = b.balancePaisa > 0 ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;
    if (aDue === 0) {
      const byOldest = (a.oldestDueAt ?? "").localeCompare(b.oldestDueAt ?? "");
      if (byOldest !== 0) return byOldest;
      return b.balancePaisa - a.balancePaisa;
    }
    return b.balancePaisa - a.balancePaisa || a.name.localeCompare(b.name);
  });
}

export interface ShoppingListEntry {
  productId: string;
  productName: string;
  strength: string;
  currentStockBaseUnits: number;
  suggestedQuantityBaseUnits: number;
  /** Suggested quantity rounded up to whole strips for strip items. */
  suggestedStrips: number | null;
  estimatedCostPaisa: number | null;
  source: "low_stock" | "manual";
  manualItemId: string | null;
}

/**
 * Shopping list: low-stock products auto-appear; manual items merge in
 * (manual target wins). Estimated cost uses last purchase cost per base unit.
 */
export function buildShoppingList(
  products: readonly Product[],
  batches: readonly Batch[],
  manualItems: readonly {
    id: string;
    productId: string;
    targetQuantityBaseUnits: number;
  }[] = [],
  lastCostPerBaseUnitByProduct: ReadonlyMap<string, number> = new Map(),
): ShoppingListEntry[] {
  const stockByProduct = new Map<string, number>();
  for (const product of products) {
    stockByProduct.set(
      product.id,
      summarizeProductStock(batches.filter((b) => b.productId === product.id))
        .sellableBaseUnits,
    );
  }
  const manualByProduct = new Map(manualItems.map((m) => [m.productId, m]));
  const entries: ShoppingListEntry[] = [];
  for (const product of products) {
    if (!product.isActive) continue;
    const stock = stockByProduct.get(product.id) ?? 0;
    const manual = manualByProduct.get(product.id);
    const isLow = stock <= product.lowStockThresholdBaseUnits;
    if (!isLow && !manual) continue;
    const suggested = manual
      ? Math.max(1, manual.targetQuantityBaseUnits)
      : Math.max(
          product.lowStockThresholdBaseUnits,
          product.lowStockThresholdBaseUnits * 2 - stock,
        );
    const lastCost = lastCostPerBaseUnitByProduct.get(product.id);
    entries.push({
      productId: product.id,
      productName: product.brandName,
      strength: product.strength,
      currentStockBaseUnits: stock,
      suggestedQuantityBaseUnits: suggested,
      suggestedStrips:
        product.piecesPerStrip > 1
          ? Math.max(1, Math.ceil(suggested / product.piecesPerStrip))
          : null,
      estimatedCostPaisa: lastCost != null ? lastCost * suggested : null,
      source: manual ? "manual" : "low_stock",
      manualItemId: manual?.id ?? null,
    });
  }
  return entries.sort(
    (a, b) =>
      a.currentStockBaseUnits - b.currentStockBaseUnits ||
      a.productName.localeCompare(b.productName),
  );
}

export { convertPurchaseUnitToBaseUnits };

export interface SupplierTotals {
  grossDuePaisa: number;
  dueCount: number;
  advancePaisa: number;
  advanceCount: number;
  /** Gross due minus advances (informational; advances are per-supplier). */
  netDuePaisa: number;
}

export function supplierTotals(
  rows: readonly { balancePaisa: number }[],
): SupplierTotals {
  let grossDuePaisa = 0;
  let dueCount = 0;
  let advancePaisa = 0;
  let advanceCount = 0;
  for (const r of rows) {
    if (r.balancePaisa > 0) {
      grossDuePaisa += r.balancePaisa;
      dueCount += 1;
    } else if (r.balancePaisa < 0) {
      advancePaisa += -r.balancePaisa;
      advanceCount += 1;
    }
  }
  return {
    grossDuePaisa,
    dueCount,
    advancePaisa,
    advanceCount,
    netDuePaisa: grossDuePaisa - advancePaisa,
  };
}
