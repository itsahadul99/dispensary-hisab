import { isBatchExpired, isValidExpiryYearMonth } from './expiry';
import { sortBatchesFefo } from './fefo';
import { calculateLineMrpPaisa } from './money';
import type { Batch, Product, SaleUnit, StockMovementDraft } from './types';
import {
  applyLooseFirstDeduction,
  applySealedFirstDeduction,
  convertSaleUnitToBaseUnits,
} from './units';

export interface BatchSaleAllocation {
  batchId: string;
  expiryYearMonth: string;
  quantityBaseUnits: number;
  mrpTotalPaisa: number;
  costTotalPaisa: number | null;
  previousTotalBaseUnits: number;
  previousLooseBaseUnits: number;
  newTotalBaseUnits: number;
  newLooseBaseUnits: number;
  stripsOpened: number;
  usedLooseFallback: boolean;
  newTotalCostRemainingPaisa: number | null;
}

export interface AllocateSaleOptions {
  product: Pick<
    Product,
    | 'id'
    | 'baseUnit'
    | 'piecesPerStrip'
    | 'stripsPerBox'
    | 'defaultMrpPerStripPaisa'
    | 'defaultMrpPerBaseUnitPaisa'
  >;
  batches: readonly Batch[];
  quantity: number;
  unit: SaleUnit;
  asOfDate?: Date;
  /**
   * For strip/box sales when sealed stock is insufficient and loose pieces must be used.
   * Per Section 9.5/9.6: warn first (`CONFIRM_LOOSE_FOR_STRIP`), proceed once confirmed.
   */
  allowLooseForSealedUnit?: boolean;
  /**
   * Per Section 9.9: when system stock is less than requested (physical stock exists),
   * warn first (`INSUFFICIENT_STOCK`), proceed with stock_mismatch if owner confirms.
   */
  allowInsufficientStockOverride?: boolean;
}

export type AllocateSaleResult =
  | {
      ok: true;
      requestedBaseUnits: number;
      allocatedFromBatchesBaseUnits: number;
      shortageBaseUnits: number;
      stockMismatch: boolean;
      usedLooseForSealedUnit: boolean;
      totalMrpPaisa: number;
      totalCostPaisa: number | null;
      hasMissingCost: boolean;
      allocations: BatchSaleAllocation[];
      movements: StockMovementDraft[];
    }
  | {
      ok: false;
      reason:
        | 'EXPIRED_STOCK_ONLY'
        | 'QUARANTINE_ONLY'
        | 'NO_STOCK'
        | 'INSUFFICIENT_STOCK'
        | 'CONFIRM_LOOSE_FOR_STRIP'
        | 'INVALID_QUANTITY';
      messageBangla: string;
      requestedBaseUnits: number;
      availableSellableBaseUnits: number;
      sealedAvailableBaseUnits: number;
      looseAvailableBaseUnits: number;
      shortageBaseUnits: number;
    };


/** Exact batch-cost allocation: selling the whole remaining batch returns every paisa. */
export function allocateBatchCostPaisa(batch: Batch, take: number): { costTotalPaisa: number | null; newTotalCostRemainingPaisa: number | null } {
  if (batch.totalCostRemainingPaisa !== undefined && batch.totalCostRemainingPaisa !== null) {
    const remaining = batch.totalCostRemainingPaisa;
    const cost = take >= batch.quantityBaseUnits ? remaining : Math.round((remaining * take) / batch.quantityBaseUnits);
    return { costTotalPaisa: cost, newTotalCostRemainingPaisa: remaining - cost };
  }
  if (batch.costPerBaseUnitPaisa === null) return { costTotalPaisa: null, newTotalCostRemainingPaisa: null };
  const cost = batch.costPerBaseUnitPaisa * take;
  return { costTotalPaisa: cost, newTotalCostRemainingPaisa: null };
}

/**
 * Allocates a sale across FEFO batches, honoring loose-first for pieces,
 * sealed-first for strips/boxes, expired batch hard block, and rush-hour mismatch override.
 */
export function allocateSale(options: AllocateSaleOptions): AllocateSaleResult {
  const {
    product,
    batches,
    quantity,
    unit,
    asOfDate = new Date(),
    allowLooseForSealedUnit = false,
    allowInsufficientStockOverride = false,
  } = options;

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return {
      ok: false,
      reason: 'INVALID_QUANTITY',
      messageBangla: 'পরিমাণ সঠিক নয়',
      requestedBaseUnits: 0,
      availableSellableBaseUnits: 0,
      sealedAvailableBaseUnits: 0,
      looseAvailableBaseUnits: 0,
      shortageBaseUnits: 0,
    };
  }

  const requestedBaseUnits = convertSaleUnitToBaseUnits(quantity, unit, {
    baseUnit: product.baseUnit,
    piecesPerStrip: product.piecesPerStrip,
    stripsPerBox: product.stripsPerBox,
  });

  const productBatches = batches.filter((b) => b.productId === product.id);
  const fefoBatches = sortBatchesFefo(productBatches, asOfDate);

  const hasAnyExpiredWithQty = productBatches.some(
    (b) =>
      b.quantityBaseUnits > 0 &&
      b.status !== 'quarantined' &&
      isValidExpiryYearMonth(b.expiryYearMonth) &&
      (b.status === 'expired' || isBatchExpired(b.expiryYearMonth, asOfDate)),
  );
  const hasAnyQuarantinedWithQty = productBatches.some(
    (b) =>
      b.quantityBaseUnits > 0 &&
      (b.status === 'quarantined' || !isValidExpiryYearMonth(b.expiryYearMonth)),
  );

  const availableSellableBaseUnits = fefoBatches.reduce(
    (sum, b) => sum + b.quantityBaseUnits,
    0,
  );
  const looseAvailableBaseUnits = fefoBatches.reduce(
    (sum, b) => sum + Math.max(0, Math.min(b.looseQuantityBaseUnits, b.quantityBaseUnits)),
    0,
  );
  const sealedAvailableBaseUnits = Math.max(
    0,
    availableSellableBaseUnits - looseAvailableBaseUnits,
  );

  // Hard block when only quarantined/expired stock exists.
  if (
    availableSellableBaseUnits === 0 &&
    (hasAnyExpiredWithQty || hasAnyQuarantinedWithQty)
  ) {
    const quarantineOnly = hasAnyQuarantinedWithQty && !hasAnyExpiredWithQty;
    return {
      ok: false,
      reason: quarantineOnly ? 'QUARANTINE_ONLY' : 'EXPIRED_STOCK_ONLY',
      messageBangla: quarantineOnly
        ? 'মেয়াদ জানা নেই (কোয়ারেন্টিন) — স্টক স্ক্রিনে মেয়াদ ঠিক করলে বিক্রি করা যাবে'
        : 'মেয়াদ শেষ, বিক্রি হবে না',
      requestedBaseUnits,
      availableSellableBaseUnits: 0,
      sealedAvailableBaseUnits: 0,
      looseAvailableBaseUnits: 0,
      shortageBaseUnits: requestedBaseUnits,
    };
  }

  const shortageBaseUnits = Math.max(0, requestedBaseUnits - availableSellableBaseUnits);

  if (shortageBaseUnits > 0 && !allowInsufficientStockOverride) {
    return {
      ok: false,
      reason: availableSellableBaseUnits === 0 ? 'NO_STOCK' : 'INSUFFICIENT_STOCK',
      messageBangla:
        availableSellableBaseUnits === 0 ? 'স্টক নাই' : 'সিস্টেমে স্টক কম আছে',
      requestedBaseUnits,
      availableSellableBaseUnits,
      sealedAvailableBaseUnits,
      looseAvailableBaseUnits,
      shortageBaseUnits,
    };
  }

  const isSealedUnitSale =
    (unit === 'strip' || unit === 'box') && product.piecesPerStrip > 1;

  // For strip/box sales: if total sellable is enough (or overridden) but sealed stock
  // across batches is not enough and loose must be used, warn before proceeding.
  if (
    isSealedUnitSale &&
    availableSellableBaseUnits >= requestedBaseUnits &&
    sealedAvailableBaseUnits < requestedBaseUnits &&
    !allowLooseForSealedUnit
  ) {
    return {
      ok: false,
      reason: 'CONFIRM_LOOSE_FOR_STRIP',
      messageBangla: 'সিল করা স্ট্রিপ নাই, খোলা পিস আছে',
      requestedBaseUnits,
      availableSellableBaseUnits,
      sealedAvailableBaseUnits,
      looseAvailableBaseUnits,
      shortageBaseUnits: 0,
    };
  }

  // Allocate across FEFO batches
  let remainingToAllocate = Math.min(requestedBaseUnits, availableSellableBaseUnits);
  const allocations: BatchSaleAllocation[] = [];
  const movements: StockMovementDraft[] = [];

  if (isSealedUnitSale) {
    // Phase A: Take from sealed stock of FEFO batches first without touching loose
    const batchStates = fefoBatches.map((b) => ({
      batch: b,
      total: b.quantityBaseUnits,
      loose: Math.max(0, Math.min(b.looseQuantityBaseUnits, b.quantityBaseUnits)),
      taken: 0,
      stripsOpened: 0,
      usedLooseFallback: false,
    }));

    for (const state of batchStates) {
      if (remainingToAllocate <= 0) break;
      const sealed = Math.max(0, state.total - state.loose);
      if (sealed <= 0) continue;

      const take = Math.min(remainingToAllocate, sealed);
      const deduction = applySealedFirstDeduction(
        state.total,
        state.loose,
        take,
        product.piecesPerStrip,
      );
      state.total = deduction.newTotalBaseUnits;
      state.loose = deduction.newLooseBaseUnits;
      state.taken += take;
      remainingToAllocate -= take;
    }

    // Phase B: If sealed wasn't enough and loose fallback is allowed (or override),
    // consume remaining loose pieces in FEFO order.
    for (const state of batchStates) {
      if (remainingToAllocate <= 0) break;
      if (state.total <= 0) continue;

      const take = Math.min(remainingToAllocate, state.total);
      const deduction = applySealedFirstDeduction(
        state.total,
        state.loose,
        take,
        product.piecesPerStrip,
      );
      state.total = deduction.newTotalBaseUnits;
      state.loose = deduction.newLooseBaseUnits;
      state.taken += take;
      state.usedLooseFallback = state.usedLooseFallback || deduction.usedLooseFallback;
      remainingToAllocate -= take;
    }

    for (const state of batchStates) {
      if (state.taken <= 0) continue;
      const b = state.batch;
      const mrpTotalPaisa = calculateLineMrpPaisa(
        state.taken,
        b.mrpPerStripPaisa,
        b.mrpPerBaseUnitPaisa,
        product.piecesPerStrip,
      );
      const { costTotalPaisa, newTotalCostRemainingPaisa } = allocateBatchCostPaisa(b, state.taken);

      allocations.push({
        batchId: b.id,
        expiryYearMonth: b.expiryYearMonth,
        quantityBaseUnits: state.taken,
        mrpTotalPaisa,
        costTotalPaisa,
        previousTotalBaseUnits: b.quantityBaseUnits,
        previousLooseBaseUnits: b.looseQuantityBaseUnits,
        newTotalBaseUnits: state.total,
        newLooseBaseUnits: state.loose,
        stripsOpened: state.stripsOpened,
        usedLooseFallback: state.usedLooseFallback,
        newTotalCostRemainingPaisa,
      });

      movements.push({
        productId: product.id,
        batchId: b.id,
        movementType: 'sale',
        quantityChangeBaseUnits: -state.taken,
        looseQuantityChange: state.loose - b.looseQuantityBaseUnits,
        referenceType: 'sale',
      });
    }
  } else {
    // Piece / base_unit / single-unit-strip sale: FEFO order, loose-first per batch
    for (const b of fefoBatches) {
      if (remainingToAllocate <= 0) break;
      const take = Math.min(remainingToAllocate, b.quantityBaseUnits);
      const deduction = applyLooseFirstDeduction(
        b.quantityBaseUnits,
        b.looseQuantityBaseUnits,
        take,
        product.piecesPerStrip,
      );

      const mrpTotalPaisa = calculateLineMrpPaisa(
        take,
        b.mrpPerStripPaisa,
        b.mrpPerBaseUnitPaisa,
        product.piecesPerStrip,
      );
      const { costTotalPaisa, newTotalCostRemainingPaisa } = allocateBatchCostPaisa(b, take);

      allocations.push({
        batchId: b.id,
        expiryYearMonth: b.expiryYearMonth,
        quantityBaseUnits: take,
        mrpTotalPaisa,
        costTotalPaisa,
        previousTotalBaseUnits: b.quantityBaseUnits,
        previousLooseBaseUnits: b.looseQuantityBaseUnits,
        newTotalBaseUnits: deduction.newTotalBaseUnits,
        newLooseBaseUnits: deduction.newLooseBaseUnits,
        stripsOpened: deduction.stripsOpened,
        usedLooseFallback: false,
        newTotalCostRemainingPaisa,
      });

      movements.push({
        productId: product.id,
        batchId: b.id,
        movementType: 'sale',
        quantityChangeBaseUnits: -take,
        looseQuantityChange: deduction.newLooseBaseUnits - b.looseQuantityBaseUnits,
        referenceType: 'sale',
      });

      remainingToAllocate -= take;
    }
  }

  let totalMrpPaisa = allocations.reduce((sum, a) => sum + a.mrpTotalPaisa, 0);
  let hasMissingCost = allocations.some((a) => a.costTotalPaisa === null);
  let totalCostPaisa: number | null = hasMissingCost
    ? null
    : allocations.reduce((sum, a) => sum + (a.costTotalPaisa ?? 0), 0);

  // Rush-hour stock mismatch override: record unbatched shortage movement & fallback MRP
  if (shortageBaseUnits > 0) {
    const shortageMrpPaisa = calculateLineMrpPaisa(
      shortageBaseUnits,
      product.defaultMrpPerStripPaisa,
      product.defaultMrpPerBaseUnitPaisa,
      product.piecesPerStrip,
    );
    totalMrpPaisa += shortageMrpPaisa;
    hasMissingCost = true;
    totalCostPaisa = null;

    movements.push({
      productId: product.id,
      batchId: null,
      movementType: 'sale',
      quantityChangeBaseUnits: -shortageBaseUnits,
      looseQuantityChange: 0,
      referenceType: 'sale',
      reason: 'stock_mismatch_override',
    });
  }

  const usedLooseForSealedUnit = allocations.some((a) => a.usedLooseFallback);

  return {
    ok: true,
    requestedBaseUnits,
    allocatedFromBatchesBaseUnits: requestedBaseUnits - shortageBaseUnits,
    shortageBaseUnits,
    stockMismatch: shortageBaseUnits > 0,
    usedLooseForSealedUnit,
    totalMrpPaisa,
    totalCostPaisa,
    hasMissingCost,
    allocations,
    movements,
  };
}
