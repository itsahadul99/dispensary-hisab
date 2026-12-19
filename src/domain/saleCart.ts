import { isBatchExpired, summarizeProductStock } from './expiry';
import { calculateLineMrpPaisa } from './money';
import { convertSaleUnitToBaseUnits } from './units';
import {
  applyRounding,
  calculateDiscount,
  evaluateCashPayment,
  type DiscountInput,
  type RoundingMode,
} from './money';
import { allocateSale, type BatchSaleAllocation } from './saleAllocation';
import type { Batch, Product, SaleUnit, StockMovementDraft } from './types';

/**
 * Phase 3 sale planning: pure functions (no DB) so the full sale math —
 * FEFO/loose allocation, discount, rounding, cash/change, baki, antibiotic
 * register entries, and undo reversal — is unit-testable. The Dexie service
 * in src/db/saleService.ts persists a plan inside one transaction.
 */

export interface CartLine {
  productId: string;
  quantity: number;
  unit: SaleUnit;
}

export interface SalePlanOptions {
  discount?: DiscountInput | null;
  roundingMode?: RoundingMode;
  /** Cash the customer handed over, integer paisa. */
  customerGavePaisa: number;
  /** Rare baki note: allow paying less than total when a name is recorded. */
  bakiName?: string | null;
  prescriptionReference?: string | null;
  /** Owner confirmed selling despite system stock being short (spec 9.9). */
  allowInsufficientStock?: boolean;
  /** Owner confirmed using loose pieces for a strip/box sale (spec 9.5). */
  allowLooseForSealedUnit?: boolean;
  /** Owner confirmed a controlled-medicine sale without prescription ref (spec 9.11). */
  controlledConfirmed?: boolean;
  asOfDate?: Date;
}

export interface PlannedSaleItem {
  productId: string;
  batchId: string | null;
  productNameSnapshot: string;
  quantityBaseUnits: number;
  soldAs: SaleUnit;
  /** Quantity in the sold unit for this cart line (for edit/restore). */
  soldQuantity: number;
  unitPricePaisa: number;
  lineTotalPaisa: number;
  costTotalPaisa: number | null;
}

export interface PlannedRegisterEntry {
  /** Which legal register this row belongs to (spec 9.10 / 9.11). */
  kind: 'antibiotic' | 'controlled';
  productId: string;
  productNameSnapshot: string;
  strength: string;
  quantityBaseUnits: number;
  prescriptionReference: string | null;
  totalPaisa: number;
}

export interface SalePlan {
  items: PlannedSaleItem[];
  /** Batch states after the sale (only batches touched). */
  updatedBatches: Batch[];
  movements: StockMovementDraft[];
  registerEntries: PlannedRegisterEntry[];
  subtotalPaisa: number;
  discountPaisa: number;
  highDiscountWarning: boolean;
  roundingAdjustmentPaisa: number;
  totalPaisa: number;
  /** Cash kept in the drawer (total, or the partial amount on a baki note). */
  cashReceivedPaisa: number;
  changePaisa: number;
  bakiPaisa: number;
  stockMismatch: boolean;
  hasAntibiotic: boolean;
  hasPrescriptionOnly: boolean;
}

export type SalePlanResult =
  | { ok: true; plan: SalePlan }
  | {
      ok: false;
      reason:
        | 'EMPTY_CART'
        | 'PRODUCT_NOT_FOUND'
        | 'EXPIRED_STOCK_ONLY'
        | 'QUARANTINE_ONLY'
        | 'NO_STOCK'
        | 'INSUFFICIENT_STOCK'
        | 'CONFIRM_LOOSE_FOR_STRIP'
        | 'INVALID_QUANTITY'
        | 'INSUFFICIENT_PAYMENT'
        | 'CONTROLLED_CONFIRM_REQUIRED';
      messageBangla: string;
      productId?: string;
    };

export function productDisplayName(product: Product): string {
  return [product.brandName, product.strength, product.dosageForm]
    .filter(Boolean)
    .join(' ');
}

export function planSale(
  products: readonly Product[],
  batches: readonly Batch[],
  lines: readonly CartLine[],
  options: SalePlanOptions,
): SalePlanResult {
  const asOfDate = options.asOfDate ?? new Date();
  const cleanLines = lines.filter((l) => l.quantity > 0);
  if (cleanLines.length === 0) {
    return { ok: false, reason: 'EMPTY_CART', messageBangla: 'কার্ট খালি' };
  }

  // Work on clones so sequential lines for the same product see prior lines.
  const working = new Map<string, Batch>(batches.map((b) => [b.id, { ...b }]));
  const items: PlannedSaleItem[] = [];
  const movements: StockMovementDraft[] = [];
  const registerEntries: PlannedRegisterEntry[] = [];
  let subtotalPaisa = 0;
  let stockMismatch = false;
  let hasAntibiotic = false;
  let hasPrescriptionOnly = false;

  for (const line of cleanLines) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) {
      return {
        ok: false,
        reason: 'PRODUCT_NOT_FOUND',
        messageBangla: 'ওষুধ পাওয়া যায়নি',
        productId: line.productId,
      };
    }
    if (product.isControlled && !options.prescriptionReference?.trim() && !options.controlledConfirmed) {
      return {
        ok: false,
        reason: 'CONTROLLED_CONFIRM_REQUIRED',
        messageBangla: 'নিয়ন্ত্রিত ওষুধ — প্রেসক্রিপশন বা নিশ্চিতকরণ লাগবে',
        productId: product.id,
      };
    }

    const result = allocateSale({
      product,
      batches: [...working.values()],
      quantity: line.quantity,
      unit: line.unit,
      asOfDate,
      allowInsufficientStockOverride: options.allowInsufficientStock ?? false,
      allowLooseForSealedUnit: options.allowLooseForSealedUnit ?? false,
    });
    if (!result.ok) {
      return {
        ok: false,
        reason: result.reason,
        messageBangla: result.messageBangla,
        productId: product.id,
      };
    }

    stockMismatch = stockMismatch || result.stockMismatch;
    hasAntibiotic = hasAntibiotic || product.isAntibiotic;
    hasPrescriptionOnly = hasPrescriptionOnly || product.isPrescriptionOnly;
    subtotalPaisa += result.totalMrpPaisa;
    movements.push(...result.movements);

    for (const alloc of result.allocations) {
      const batch = working.get(alloc.batchId);
      if (batch) {
        batch.quantityBaseUnits = alloc.newTotalBaseUnits;
        batch.looseQuantityBaseUnits = alloc.newLooseBaseUnits;
        batch.totalCostRemainingPaisa = alloc.newTotalCostRemainingPaisa;
        batch.status = alloc.newTotalBaseUnits <= 0 ? 'finished' : batch.status;
      }
      items.push(toPlannedItem(product, line, alloc));
    }
    if (result.shortageBaseUnits > 0) {
      // Unknown-batch shortage line (spec 9.9): price at product default MRP.
      const shortageTotal =
        result.totalMrpPaisa -
        result.allocations.reduce((s, a) => s + a.mrpTotalPaisa, 0);
      items.push({
        productId: product.id,
        batchId: null,
        productNameSnapshot: productDisplayName(product),
        quantityBaseUnits: result.shortageBaseUnits,
        soldAs: line.unit,
        soldQuantity: line.quantity,
        unitPricePaisa:
          result.shortageBaseUnits > 0
            ? Math.round(shortageTotal / result.shortageBaseUnits)
            : 0,
        lineTotalPaisa: shortageTotal,
        costTotalPaisa: null,
      });
    }

    if (product.isControlled) {
      registerEntries.push({
        kind: 'controlled',
        productId: product.id,
        productNameSnapshot: productDisplayName(product),
        strength: product.strength,
        quantityBaseUnits: result.requestedBaseUnits,
        prescriptionReference: options.prescriptionReference?.trim() || null,
        totalPaisa: result.totalMrpPaisa,
      });
    }
    if (product.isAntibiotic) {
      registerEntries.push({
        kind: 'antibiotic',
        productId: product.id,
        productNameSnapshot: productDisplayName(product),
        strength: product.strength,
        quantityBaseUnits: result.requestedBaseUnits,
        prescriptionReference: options.prescriptionReference?.trim() || null,
        totalPaisa: result.totalMrpPaisa,
      });
    }
  }

  const discount = calculateDiscount(subtotalPaisa, options.discount ?? null);
  const rounding = applyRounding(discount.afterDiscountPaisa, options.roundingMode ?? 'exact');
  const bakiName = options.bakiName?.trim() || null;
  const payment = evaluateCashPayment(
    rounding.finalTotalPaisa,
    Math.max(0, options.customerGavePaisa),
    Boolean(bakiName),
  );
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_PAYMENT',
      messageBangla: payment.errorBangla,
    };
  }

  const touchedIds = new Set(items.map((i) => i.batchId).filter(Boolean));
  return {
    ok: true,
    plan: {
      items,
      updatedBatches: [...working.values()].filter((b) => touchedIds.has(b.id)),
      movements,
      registerEntries,
      subtotalPaisa,
      discountPaisa: discount.discountPaisa,
      highDiscountWarning: discount.highDiscountWarning,
      roundingAdjustmentPaisa: rounding.roundingAdjustmentPaisa,
      totalPaisa: rounding.finalTotalPaisa,
      cashReceivedPaisa: payment.cashReceivedPaisa,
      changePaisa: payment.changePaisa,
      bakiPaisa: payment.bakiPaisa,
      stockMismatch,
      hasAntibiotic,
      hasPrescriptionOnly,
    },
  };
}

function toPlannedItem(
  product: Product,
  line: CartLine,
  alloc: BatchSaleAllocation,
): PlannedSaleItem {
  return {
    productId: product.id,
    batchId: alloc.batchId,
    productNameSnapshot: productDisplayName(product),
    quantityBaseUnits: alloc.quantityBaseUnits,
    soldAs: line.unit,
    soldQuantity: line.quantity,
    unitPricePaisa:
      alloc.quantityBaseUnits > 0
        ? Math.round(alloc.mrpTotalPaisa / alloc.quantityBaseUnits)
        : 0,
    lineTotalPaisa: alloc.mrpTotalPaisa,
    costTotalPaisa: alloc.costTotalPaisa,
  };
}

export type SaleConfirmationReason = 'over_stock' | 'high_discount';

/**
 * Sales that must never complete on a single tap: selling more than the
 * system stock (a quantity typo can create a huge sale) and a discount
 * over 20% (a discount typo can make the sale free). The UI must show an
 * explicit confirmation naming the amounts before completing either.
 */
export function saleConfirmationReasons(plan: {
  stockMismatch: boolean;
  highDiscountWarning: boolean;
  discountPaisa?: number;
  subtotalPaisa?: number;
}): SaleConfirmationReason[] {
  const reasons: SaleConfirmationReason[] = [];
  if (plan.stockMismatch) reasons.push('over_stock');
  // Confirm any meaningful discount, not only >20%: >=10% of the bill or
  // >= ৳100. A small routine ৳2-5 rounding discount stays one-tap.
  const discount = plan.discountPaisa ?? 0;
  const subtotal = plan.subtotalPaisa ?? 0;
  const meaningfulDiscount =
    discount >= 10000 || (subtotal > 0 && discount * 100 >= subtotal * 10);
  if (plan.highDiscountWarning || meaningfulDiscount) reasons.push('high_discount');
  return reasons;
}

/** MRP estimate for one cart line, shown even when the whole plan is blocked. */
export function estimateCartLinePaisa(product: Product, line: CartLine): number {
  const baseUnits = convertSaleUnitToBaseUnits(line.quantity, line.unit, {
    baseUnit: product.baseUnit,
    piecesPerStrip: product.piecesPerStrip,
    stripsPerBox: product.stripsPerBox,
  });
  if (baseUnits <= 0) return 0;
  return calculateLineMrpPaisa(
    baseUnits,
    product.defaultMrpPerStripPaisa,
    product.defaultMrpPerBaseUnitPaisa,
    product.piecesPerStrip,
  );
}

export interface ShortCartLine {
  productId: string;
  productName: string;
  requestedBaseUnits: number;
  availableBaseUnits: number;
}

/** Only the lines that are actually short (for the over-stock dialog). */
export function shortCartLines(
  products: readonly Product[],
  batches: readonly Batch[],
  lines: readonly CartLine[],
  asOfDate: Date = new Date(),
): ShortCartLine[] {
  const requested = new Map<string, number>();
  for (const line of lines) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) continue;
    const base = convertSaleUnitToBaseUnits(line.quantity, line.unit, {
      baseUnit: product.baseUnit,
      piecesPerStrip: product.piecesPerStrip,
      stripsPerBox: product.stripsPerBox,
    });
    requested.set(product.id, (requested.get(product.id) ?? 0) + base);
  }
  const out: ShortCartLine[] = [];
  for (const [productId, req] of requested) {
    const product = products.find((p) => p.id === productId)!;
    const available = summarizeProductStock(
      batches.filter((b) => b.productId === productId),
      asOfDate,
    ).sellableBaseUnits;
    if (req > available) {
      out.push({
        productId,
        productName: productDisplayName(product),
        requestedBaseUnits: req,
        availableBaseUnits: available,
      });
    }
  }
  return out;
}

/** Preview-only totals for the UI (cash assumed exact, so payment never blocks). */
export function previewCart(
  products: readonly Product[],
  batches: readonly Batch[],
  lines: readonly CartLine[],
  options: Omit<SalePlanOptions, 'customerGavePaisa'> = {},
): SalePlanResult {
  const first = planSale(products, batches, lines, {
    ...options,
    customerGavePaisa: Number.MAX_SAFE_INTEGER,
  });
  return first;
}

export interface UndoPlanItem {
  productId: string;
  batchId: string | null;
  quantityBaseUnits: number;
  costTotalPaisa: number | null;
}

export interface UndoPlan {
  /** Batch states after restoring the sale (only batches touched). */
  restoredBatches: Batch[];
  movements: StockMovementDraft[];
  /** Cash to take back out of the drawer. */
  cashRefundPaisa: number;
}

/**
 * Reversal for undo/edit (spec 9.13): stock goes back to the same batches,
 * loose quantity is restored from the original sale movements, batch cost is
 * added back, and the cash kept from the sale is refunded from the drawer.
 */
export function planUndoSale(
  batches: readonly Batch[],
  items: readonly UndoPlanItem[],
  originalMovements: readonly {
    batchId: string | null;
    movementType: string;
    looseQuantityChange: number;
  }[],
  cashReceivedPaisa: number,
  asOfDate: Date = new Date(),
): UndoPlan {
  const working = new Map<string, Batch>(batches.map((b) => [b.id, { ...b }]));
  const movements: StockMovementDraft[] = [];

  for (const item of items) {
    if (!item.batchId) continue; // shortage line: nothing was taken from a batch
    const batch = working.get(item.batchId);
    if (!batch) continue;
    const original = originalMovements.find(
      (m) => m.batchId === item.batchId && m.movementType === 'sale',
    );
    const looseRestore = original ? -original.looseQuantityChange : 0;
    batch.quantityBaseUnits += item.quantityBaseUnits;
    batch.looseQuantityBaseUnits = Math.max(
      0,
      Math.min(batch.quantityBaseUnits, batch.looseQuantityBaseUnits + looseRestore),
    );
    if (batch.totalCostRemainingPaisa != null && item.costTotalPaisa != null) {
      batch.totalCostRemainingPaisa += item.costTotalPaisa;
    }
    batch.status = isBatchExpired(batch.expiryYearMonth, asOfDate)
      ? 'expired'
      : 'active';
    movements.push({
      productId: item.productId,
      batchId: item.batchId,
      movementType: 'sale_return',
      quantityChangeBaseUnits: item.quantityBaseUnits,
      looseQuantityChange: looseRestore,
      referenceType: 'sale_undo',
      reason: 'বিক্রি বাতিল/সংশোধন',
    });
  }

  const touchedIds = new Set(items.map((i) => i.batchId).filter(Boolean));
  return {
    restoredBatches: [...working.values()].filter((b) => touchedIds.has(b.id)),
    movements,
    cashRefundPaisa: Math.max(0, cashReceivedPaisa),
  };
}

/** Rebuild cart lines from a completed sale's items (for last-sale edit). */
export function cartLinesFromSaleItems(
  items: readonly { productId: string; quantityBaseUnits: number; soldAs: string }[],
  products: readonly Product[],
): CartLine[] {
  const grouped = new Map<string, CartLine>();
  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    const piecesPerStrip = product?.piecesPerStrip ?? 1;
    let unit: SaleUnit = 'piece';
    let quantity = item.quantityBaseUnits;
    if (item.soldAs === 'strip' && piecesPerStrip > 1 && item.quantityBaseUnits % piecesPerStrip === 0) {
      unit = 'strip';
      quantity = item.quantityBaseUnits / piecesPerStrip;
    } else if (
      item.soldAs === 'box' &&
      product &&
      item.quantityBaseUnits % (piecesPerStrip * product.stripsPerBox) === 0
    ) {
      unit = 'box';
      quantity = item.quantityBaseUnits / (piecesPerStrip * product.stripsPerBox);
    } else if (item.soldAs === 'base_unit') {
      unit = 'base_unit';
    }
    const key = `${item.productId}|${unit}`;
    const existing = grouped.get(key);
    if (existing) existing.quantity += quantity;
    else grouped.set(key, { productId: item.productId, quantity, unit });
  }
  return [...grouped.values()];
}
