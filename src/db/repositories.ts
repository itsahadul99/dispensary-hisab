import { evaluateExpiry, summarizeProductStock } from "../domain/expiry";
import { searchProducts } from "../domain/search";
import type { Batch, Product } from "../domain/types";
import { formatStockDisplay } from "../domain/units";
import { db, getDeviceId, newId, type DispensaryDb } from "./database";
import { recordEvent } from "./eventService";

export interface StockRow {
  product: Product;
  batches: Batch[];
  totalBaseUnits: number;
  looseBaseUnits: number;
  stockLabel: string;
  nearestExpiry: string | null;
  expirySeverity: ReturnType<typeof evaluateExpiry>["severity"] | "unknown";
  isLowStock: boolean;
  stockValueCostPaisa: number;
  /** Unknown-expiry stock held back from sale (explains a 0 headline). */
  quarantinedBaseUnits: number;
  expiredBaseUnits: number;
}

export async function listStockRows(
  database: DispensaryDb = db,
  query = "",
): Promise<StockRow[]> {
  const [products, batches] = await Promise.all([
    database.products.toArray(),
    database.batches.toArray(),
  ]);
  const stockMap = new Map<string, number>();
  for (const product of products)
    stockMap.set(
      product.id,
      summarizeProductStock(batches.filter((b) => b.productId === product.id))
        .sellableBaseUnits,
    );
  const ordered = searchProducts(products, query, stockMap, 500);
  return ordered.map((product) => {
    const own = batches
      .filter((b) => b.productId === product.id && b.quantityBaseUnits > 0)
      .sort((a, b) =>
        (a.expiryYearMonth || "9999-12").localeCompare(
          b.expiryYearMonth || "9999-12",
        ),
      );
    const summary = summarizeProductStock(own);
    const active = own.filter(
      (b) =>
        b.status === "active" &&
        b.expiryYearMonth &&
        evaluateExpiry(b.expiryYearMonth).severity !== "expired",
    );
    const total = summary.sellableBaseUnits;
    const loose = summary.looseSellableBaseUnits;
    const nearest =
      active.find((b) => b.expiryYearMonth)?.expiryYearMonth ?? null;
    return {
      product,
      batches: own,
      totalBaseUnits: total,
      looseBaseUnits: loose,
      stockLabel: formatStockDisplay(
        total,
        loose,
        product.piecesPerStrip,
        product.baseUnit,
      ).label,
      nearestExpiry: nearest,
      expirySeverity: nearest ? evaluateExpiry(nearest).severity : "unknown",
      isLowStock: total <= product.lowStockThresholdBaseUnits,
      quarantinedBaseUnits: summary.quarantinedBaseUnits,
      expiredBaseUnits: summary.expiredBaseUnits,
      stockValueCostPaisa: active.reduce(
        (s, b) =>
          s +
          (b.totalCostRemainingPaisa ??
            (b.costPerBaseUnitPaisa ?? 0) * b.quantityBaseUnits),
        0,
      ),
    };
  });
}

export interface OpeningStockInput {
  productId: string;
  sealedStrips: number;
  looseUnits: number;
  baseQuantity: number; // for bottle/vial/etc when piecesPerStrip = 1
  expiryYearMonth: string; // '' = unknown, quarantined pending fix
  batchNumber?: string;
  mrpPerStripPaisa?: number | null;
  totalCostPaisa?: number | null;
}

export async function addOpeningStock(
  input: OpeningStockInput,
  database: DispensaryDb = db,
): Promise<Batch> {
  const product = await database.products.get(input.productId);
  if (!product) throw new Error("ওষুধ পাওয়া যায়নি");
  const isStripItem = product.piecesPerStrip > 1;
  const quantity = isStripItem
    ? input.sealedStrips * product.piecesPerStrip + input.looseUnits
    : input.baseQuantity;
  const loose = isStripItem ? input.looseUnits : 0;
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new Error("পরিমাণ সঠিক নয়");
  if (
    input.expiryYearMonth &&
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(input.expiryYearMonth)
  ) {
    throw new Error("মেয়াদ YYYY-MM আকারে দিন");
  }
  const now = new Date().toISOString();
  const batch: Batch = {
    id: newId("batch"),
    productId: product.id,
    supplierId: null,
    batchNumber: input.batchNumber?.trim() || null,
    expiryYearMonth: input.expiryYearMonth,
    mrpPerStripPaisa: input.mrpPerStripPaisa ?? product.defaultMrpPerStripPaisa,
    mrpPerBaseUnitPaisa: product.defaultMrpPerBaseUnitPaisa,
    costPerBaseUnitPaisa:
      input.totalCostPaisa != null
        ? Math.round(input.totalCostPaisa / quantity)
        : null,
    totalCostRemainingPaisa: input.totalCostPaisa ?? null,
    originalQuantityBaseUnits: quantity,
    quantityBaseUnits: quantity,
    looseQuantityBaseUnits: loose,
    status: input.expiryYearMonth ? "active" : "quarantined",
    purchaseId: null,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };
  const deviceId = await getDeviceId(database);
  await database.transaction(
    "rw",
    database.batches,
    database.stockMovements,
    database.events,
    async () => {
      await database.batches.add(batch);
      await database.stockMovements.add({
        id: newId("movement"),
        productId: product.id,
        batchId: batch.id,
        movementType: "opening_stock",
        quantityChangeBaseUnits: quantity,
        looseQuantityChange: loose,
        referenceType: "opening_stock",
        referenceId: batch.id,
        reason: input.expiryYearMonth ? null : "মেয়াদ জানা নাই",
        deviceId,
        createdAt: now,
      });
      await recordEvent(database, {
        deviceId,
        type: "opening_stock_added",
        entityType: "batch",
        entityId: batch.id,
        payload: { productId: product.id, quantityBaseUnits: quantity },
      });
    },
  );
  return batch;
}

export interface NewProductInput {
  brandName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  company: string;
  piecesPerStrip: number;
  stripsPerBox: number;
  mrpPerStripPaisa: number | null;
  mrpPerBaseUnitPaisa: number;
  aliases: string[];
  lowStockThresholdBaseUnits?: number;
  isAntibiotic?: boolean;
  isPrescriptionOnly?: boolean;
  isControlled?: boolean;
}

export async function addProduct(
  input: NewProductInput,
  database: DispensaryDb = db,
): Promise<Product> {
  if (!input.brandName.trim()) throw new Error("ওষুধের নাম দিন");
  const all = await database.products.toArray();
  const duplicate = all.some(
    (p) =>
      p.brandName.toLowerCase() === input.brandName.trim().toLowerCase() &&
      p.strength.toLowerCase() === input.strength.trim().toLowerCase() &&
      p.dosageForm.toLowerCase() === input.dosageForm.trim().toLowerCase() &&
      p.company.toLowerCase() === input.company.trim().toLowerCase(),
  );
  if (duplicate) throw new Error("একই ওষুধ আগেই আছে");
  const now = new Date().toISOString();
  const product: Product = {
    id: newId("product"),
    brandName: input.brandName.trim(),
    genericName: input.genericName.trim(),
    strength: input.strength.trim(),
    dosageForm: input.dosageForm.trim() || "Tablet",
    company: input.company.trim(),
    baseUnit: input.piecesPerStrip > 1 ? "piece" : "bottle",
    piecesPerStrip: Math.max(1, input.piecesPerStrip),
    stripsPerBox: Math.max(1, input.stripsPerBox),
    defaultMrpPerStripPaisa: input.mrpPerStripPaisa,
    defaultMrpPerBaseUnitPaisa: input.mrpPerBaseUnitPaisa,
    lowStockThresholdBaseUnits:
      input.lowStockThresholdBaseUnits ??
      (input.piecesPerStrip > 1 ? 20 : 5),
    isAntibiotic: input.isAntibiotic ?? false,
    isPrescriptionOnly: input.isPrescriptionOnly ?? false,
    isControlled: input.isControlled ?? false,
    storageType: "normal",
    aliases: input.aliases,
    barcode: null,
    isActive: true,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  };
  await database.products.add(product);
  await recordEvent(database, {
    type: "product_added",
    entityType: "product",
    entityId: product.id,
    payload: { brandName: product.brandName },
  });
  return product;
}

export async function getHomeCounts(database: DispensaryDb = db) {
  const [rows, suppliers, supplierLedger, pendingPurchases] = await Promise.all(
    [
      listStockRows(database),
      database.suppliers.toArray(),
      database.supplierLedger.toArray(),
      database.purchases.where("status").equals("pending_entry").toArray(),
    ],
  );
  const balanceBySupplier = new Map<string, number>();
  for (const supplier of suppliers)
    balanceBySupplier.set(supplier.id, supplier.openingDuePaisa);
  for (const entry of supplierLedger) {
    balanceBySupplier.set(
      entry.supplierId,
      (balanceBySupplier.get(entry.supplierId) ?? 0) + entry.balanceDeltaPaisa,
    );
  }
  const dueBalances = [...balanceBySupplier.values()].filter((b) => b > 0);
  const advanceBalances = [...balanceBySupplier.values()].filter((b) => b < 0);
  return {
    productCount: rows.length,
    lowStockCount: rows.filter((r) => r.isLowStock).length,
    nearExpiryCount: rows.filter(
      (r) =>
        r.expirySeverity === "critical_30" ||
        r.expirySeverity === "warning_90" ||
        r.expirySeverity === "expired",
    ).length,
    pendingFixCount: rows.filter((r) =>
      r.batches.some((b) => b.status === "quarantined"),
    ).length,
    stockValueCostPaisa: rows.reduce((s, r) => s + r.stockValueCostPaisa, 0),
    supplierDueTotalPaisa: dueBalances.reduce((s, b) => s + b, 0),
    supplierDueCount: dueBalances.length,
    supplierAdvanceTotalPaisa: -advanceBalances.reduce((s, b) => s + b, 0),
    supplierAdvanceCount: advanceBalances.length,
    pendingPurchaseCount: pendingPurchases.length,
  };
}

/** Facts for auto-ticking the first-run setup checklist from real data. */
export async function getSetupFacts(
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
) {
  const businessDate = `${asOfDate.getFullYear()}-${String(asOfDate.getMonth() + 1).padStart(2, "0")}-${String(asOfDate.getDate()).padStart(2, "0")}`;
  const [
    products,
    batches,
    suppliers,
    supplierLedger,
    cashLedger,
    shop,
    owner,
    onboarding,
    openingSkipped,
    lastExport,
    purchases,
    sales,
    dayCloses,
  ] = await Promise.all([
    database.products.toArray(),
    database.batches.toArray(),
    database.suppliers.toArray(),
    database.supplierLedger.toArray(),
    database.cashLedger.toArray(),
    database.meta.get("shopName"),
    database.meta.get("ownerName"),
    database.meta.get("onboardingDone"),
    database.meta.get("openingCashSkippedDate"),
    database.meta.get("lastExportAt"),
    database.purchases.toArray(),
    database.sales.toArray(),
    database.dayCloses.toArray(),
  ]);
  const demoProductIds = new Set(products.filter((p) => p.isDemo).map((p) => p.id));
  const demoSupplierIds = new Set(suppliers.filter((s) => s.isDemo).map((s) => s.id));
  return {
    shopName: shop?.value ?? "",
    ownerName: owner?.value ?? "",
    onboardingDone: onboarding?.value === "1",
    businessDate,
    hasDemoData:
      demoProductIds.size > 0 ||
      batches.some((b) => b.isDemo) ||
      suppliers.some((s) => s.isDemo),
    hasRealMedicine: products.some((p) => !p.isDemo),
    hasRealStock: batches.some(
      (b) =>
        !b.isDemo &&
        !demoProductIds.has(b.productId) &&
        b.quantityBaseUnits > 0,
    ),
    hasPurchase: purchases.some(
      (p) => !demoSupplierIds.has(p.supplierId ?? ""),
    ),
    hasSale: sales.some((s) => s.status === "completed"),
    hasDayClose: dayCloses.length > 0,
    hasSupplierDue:
      suppliers.some((s) => !s.isDemo && s.openingDuePaisa > 0) ||
      supplierLedger.length > 0,
    hasOpeningCash: cashLedger.some((e) => e.type === "opening_cash"),
    hasOpeningCashToday: cashLedger.some(
      (e) => e.type === "opening_cash" && e.businessDate === businessDate,
    ),
    openingCashSkippedDate: openingSkipped?.value ?? null,
    lastExportAt: lastExport?.value ?? null,
  };
}
