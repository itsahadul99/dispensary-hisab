import { tr } from "../i18n";
import type {
  PurchaseItemRecord,
  PurchaseRecord,
  SaleItemRecord,
  SaleRecord,
  SupplierRecord,
} from "../db/database";
import { formatStockDisplay } from "./units";
import type { Product } from "./types";

/**
 * Detail rows behind report/home figures. A count the owner cannot open is
 * useless at the counter: every figure must land on the actual medicines,
 * sales or purchases that make it up.
 */

export interface SaleDetail {
  sale: SaleRecord;
  items: SaleItemRecord[];
  /** Profit on items whose cost is known; null when no cost is known. */
  profitPaisa: number | null;
}

export function buildSaleDetails(
  sales: readonly SaleRecord[],
  items: readonly SaleItemRecord[],
  businessDate?: string,
): SaleDetail[] {
  const itemsBySale = new Map<string, SaleItemRecord[]>();
  for (const item of items) {
    const list = itemsBySale.get(item.saleId) ?? [];
    list.push(item);
    itemsBySale.set(item.saleId, list);
  }
  return sales
    .filter((s) => s.status === "completed")
    .filter((s) => !businessDate || s.businessDate === businessDate)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((sale) => {
      const own = itemsBySale.get(sale.id) ?? [];
      const known = own.filter((i) => i.costTotalPaisa != null);
      return {
        sale,
        items: own,
        profitPaisa:
          known.length > 0
            ? known.reduce(
                (sum, i) => sum + i.lineTotalPaisa - (i.costTotalPaisa ?? 0),
                0,
              )
            : null,
      };
    });
}

export function todayProfitPaisa(details: readonly SaleDetail[]): number {
  return details.reduce((sum, d) => sum + (d.profitPaisa ?? 0), 0);
}

export interface PurchaseDetailLine {
  item: PurchaseItemRecord;
  productName: string;
  quantityLabel: string;
}

export interface PurchaseDetail {
  purchase: PurchaseRecord;
  supplierName: string | null;
  lines: PurchaseDetailLine[];
}

export function buildPurchaseDetails(
  purchases: readonly PurchaseRecord[],
  items: readonly PurchaseItemRecord[],
  products: readonly Product[],
  suppliers: readonly SupplierRecord[],
  businessDate?: string,
): PurchaseDetail[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const supplierById = new Map(suppliers.map((s) => [s.id, s.name]));
  const itemsByPurchase = new Map<string, PurchaseItemRecord[]>();
  for (const item of items) {
    const list = itemsByPurchase.get(item.purchaseId) ?? [];
    list.push(item);
    itemsByPurchase.set(item.purchaseId, list);
  }
  return purchases
    .filter((p) => p.status !== "cancelled")
    .filter((p) => !businessDate || p.businessDate === businessDate)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((purchase) => ({
      purchase,
      supplierName: purchase.supplierId
        ? (supplierById.get(purchase.supplierId) ?? null)
        : null,
      lines: (itemsByPurchase.get(purchase.id) ?? []).map((item) => {
        const product = productById.get(item.productId);
        const totalQty = item.quantityBaseUnits + item.freeQuantityBaseUnits;
        return {
          item,
          productName: product
            ? `${product.brandName} ${product.strength}`.trim()
            : "ওষুধ",
          quantityLabel: product
            ? formatStockDisplay(
                totalQty,
                0,
                product.piecesPerStrip,
                product.baseUnit,
              ).label +
              (item.freeQuantityBaseUnits > 0
                ? tr(` (বোনাস ${item.freeQuantityBaseUnits})`)
                : "")
            : `${totalQty}`,
        };
      }),
    }));
}
