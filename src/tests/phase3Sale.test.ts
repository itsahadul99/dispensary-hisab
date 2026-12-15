import { describe, expect, it } from 'vitest';
import {
  cartLinesFromSaleItems,
  planSale,
  planUndoSale,
} from '../domain/saleCart';
import type { Batch, Product } from '../domain/types';

const AS_OF = new Date('2026-12-15T10:00:00');

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-napa', brandName: 'Napa', genericName: 'Paracetamol', strength: '500 mg',
    dosageForm: 'Tablet', company: 'Beximco', baseUnit: 'piece', piecesPerStrip: 10,
    stripsPerBox: 10, defaultMrpPerStripPaisa: 1200, defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20, isAntibiotic: false, isPrescriptionOnly: false,
    isControlled: false, storageType: 'normal', aliases: ['nepa'], isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: 'b1', productId: 'p-napa', supplierId: null, batchNumber: 'B1',
    expiryYearMonth: '2027-06', mrpPerStripPaisa: 1200, mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 100, totalCostRemainingPaisa: 11700,
    quantityBaseUnits: 117, looseQuantityBaseUnits: 7, status: 'active',
    purchaseId: null, createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z', ...overrides,
  };
}

describe('Phase 3 sale plan: cash, discount, rounding', () => {
  it('3 piece at ৳12/strip = ৳3.60, gave ৳10, change ৳6.40 (acceptance 11/12)', () => {
    const res = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 3, unit: 'piece' }],
      { customerGavePaisa: 1000, asOfDate: AS_OF });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.subtotalPaisa).toBe(360);
    expect(res.plan.totalPaisa).toBe(360);
    expect(res.plan.changePaisa).toBe(640);
    expect(res.plan.cashReceivedPaisa).toBe(360);
    // loose-first: 7 loose -> 4 loose, sealed untouched
    expect(res.plan.updatedBatches[0].quantityBaseUnits).toBe(114);
    expect(res.plan.updatedBatches[0].looseQuantityBaseUnits).toBe(4);
  });

  it('rounding up to ৳4 records +0.40 adjustment, change ৳6 (acceptance 13)', () => {
    const res = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 3, unit: 'piece' }],
      { customerGavePaisa: 1000, roundingMode: 'round_up', asOfDate: AS_OF });
    expect(res.ok && res.plan.totalPaisa).toBe(400);
    expect(res.ok && res.plan.roundingAdjustmentPaisa).toBe(40);
    expect(res.ok && res.plan.changePaisa).toBe(600);
  });

  it('percent and taka discount clamp at zero, high discount warns (acceptance 14)', () => {
    const pct = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 1, unit: 'strip' }],
      { customerGavePaisa: 2000, discount: { mode: 'percent', percent: 10 }, asOfDate: AS_OF });
    expect(pct.ok && pct.plan.discountPaisa).toBe(120);
    expect(pct.ok && pct.plan.totalPaisa).toBe(1080);

    const huge = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 1, unit: 'strip' }],
      { customerGavePaisa: 0, discount: { mode: 'taka', amountPaisa: 99999 }, asOfDate: AS_OF });
    expect(huge.ok && huge.plan.totalPaisa).toBe(0);
    expect(huge.ok && huge.plan.highDiscountWarning).toBe(true);
  });

  it('paying less without baki note is blocked; with baki name cash kept is partial (15/16)', () => {
    const blocked = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 1, unit: 'strip' }],
      { customerGavePaisa: 500, asOfDate: AS_OF });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe('INSUFFICIENT_PAYMENT');

    const baki = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 1, unit: 'strip' }],
      { customerGavePaisa: 500, bakiName: 'Rahim', asOfDate: AS_OF });
    expect(baki.ok && baki.plan.cashReceivedPaisa).toBe(500);
    expect(baki.ok && baki.plan.bakiPaisa).toBe(700);
    expect(baki.ok && baki.plan.changePaisa).toBe(0);
  });
});

describe('Phase 3 sale plan: FEFO, loose, expired, mismatch', () => {
  it('multi-batch FEFO takes earliest expiry first, loose-first (acceptance 6/8)', () => {
    const early = batch({ id: 'early', expiryYearMonth: '2027-01', quantityBaseUnits: 24, looseQuantityBaseUnits: 4, totalCostRemainingPaisa: 2400 });
    const late = batch({ id: 'late', expiryYearMonth: '2027-12', quantityBaseUnits: 100, looseQuantityBaseUnits: 0, totalCostRemainingPaisa: 10000 });
    const res = planSale([product()], [late, early], [{ productId: 'p-napa', quantity: 30, unit: 'piece' }],
      { customerGavePaisa: 10000, asOfDate: AS_OF });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.items.map((i) => [i.batchId, i.quantityBaseUnits])).toEqual([['early', 24], ['late', 6]]);
    const lateAfter = res.plan.updatedBatches.find((b) => b.id === 'late')!;
    // 100 - 6 piece: open 1 strip, loose remains 4
    expect(lateAfter.quantityBaseUnits).toBe(94);
    expect(lateAfter.looseQuantityBaseUnits).toBe(4);
  });

  it('expired-only stock is hard blocked, no override (acceptance 7)', () => {
    const expired = batch({ expiryYearMonth: '2026-11', status: 'active' });
    const res = planSale([product()], [expired], [{ productId: 'p-napa', quantity: 3, unit: 'piece' }],
      { customerGavePaisa: 1000, allowInsufficientStock: true, asOfDate: AS_OF });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('EXPIRED_STOCK_ONLY');
  });

  it('strip sale prefers sealed, loose unchanged (acceptance 4)', () => {
    const res = planSale([product()], [batch()], [{ productId: 'p-napa', quantity: 1, unit: 'strip' }],
      { customerGavePaisa: 2000, asOfDate: AS_OF });
    expect(res.ok && res.plan.updatedBatches[0].quantityBaseUnits).toBe(107);
    expect(res.ok && res.plan.updatedBatches[0].looseQuantityBaseUnits).toBe(7);
  });

  it('insufficient stock needs owner confirm, then mismatch shortage line (acceptance 9)', () => {
    const low = batch({ quantityBaseUnits: 2, looseQuantityBaseUnits: 2, totalCostRemainingPaisa: 200 });
    const blocked = planSale([product()], [low], [{ productId: 'p-napa', quantity: 5, unit: 'piece' }],
      { customerGavePaisa: 1000, asOfDate: AS_OF });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe('INSUFFICIENT_STOCK');

    const confirmed = planSale([product()], [low], [{ productId: 'p-napa', quantity: 5, unit: 'piece' }],
      { customerGavePaisa: 1000, allowInsufficientStock: true, asOfDate: AS_OF });
    expect(confirmed.ok && confirmed.plan.stockMismatch).toBe(true);
    expect(confirmed.ok && confirmed.plan.totalPaisa).toBe(600);
    expect(confirmed.ok && confirmed.plan.items.some((i) => i.batchId === null && i.quantityBaseUnits === 3)).toBe(true);
  });

  it('two lines for same product allocate sequentially', () => {
    const res = planSale([product()], [batch()], [
      { productId: 'p-napa', quantity: 5, unit: 'piece' },
      { productId: 'p-napa', quantity: 5, unit: 'piece' },
    ], { customerGavePaisa: 2000, asOfDate: AS_OF });
    expect(res.ok && res.plan.updatedBatches[0].quantityBaseUnits).toBe(107);
    // 7 loose: first 5 from loose (2 left), next 5 opens a strip (7 loose left)
    expect(res.ok && res.plan.updatedBatches[0].looseQuantityBaseUnits).toBe(7);
  });
});

describe('Phase 3 antibiotic register and undo', () => {
  it('antibiotic sale creates a register entry with prescription ref (acceptance 34)', () => {
    const anti = product({ id: 'p-azi', brandName: 'Azithrocin', genericName: 'Azithromycin', strength: '500 mg', piecesPerStrip: 3, defaultMrpPerStripPaisa: 9000, defaultMrpPerBaseUnitPaisa: 3000, isAntibiotic: true, isPrescriptionOnly: true });
    const antiBatch = batch({ id: 'ba', productId: 'p-azi', quantityBaseUnits: 30, looseQuantityBaseUnits: 0, mrpPerStripPaisa: 9000, mrpPerBaseUnitPaisa: 3000, totalCostRemainingPaisa: 75000 });
    const res = planSale([anti], [antiBatch], [{ productId: 'p-azi', quantity: 3, unit: 'piece' }],
      { customerGavePaisa: 10000, prescriptionReference: 'Rx-123', asOfDate: AS_OF });
    expect(res.ok && res.plan.hasAntibiotic).toBe(true);
    expect(res.ok && res.plan.registerEntries).toHaveLength(1);
    expect(res.ok && res.plan.registerEntries[0].prescriptionReference).toBe('Rx-123');
    expect(res.ok && res.plan.registerEntries[0].quantityBaseUnits).toBe(3);
    expect(res.ok && res.plan.registerEntries[0].totalPaisa).toBe(9000);
  });

  it('undo restores stock, loose, batch cost, and refunds drawer cash', () => {
    const before = batch();
    const sale = planSale([product()], [before], [{ productId: 'p-napa', quantity: 12, unit: 'piece' }],
      { customerGavePaisa: 2000, asOfDate: AS_OF });
    expect(sale.ok).toBe(true);
    if (!sale.ok) return;
    const after = sale.plan.updatedBatches[0];
    expect(after.quantityBaseUnits).toBe(105);
    // 7 loose + open 1 strip (10) - 12 sold = 5 loose
    expect(after.looseQuantityBaseUnits).toBe(5);

    const undo = planUndoSale([after], sale.plan.items, sale.plan.movements, sale.plan.cashReceivedPaisa, AS_OF);
    const restored = undo.restoredBatches[0];
    expect(restored.quantityBaseUnits).toBe(117);
    expect(restored.looseQuantityBaseUnits).toBe(7);
    expect(restored.totalCostRemainingPaisa).toBe(before.totalCostRemainingPaisa);
    expect(restored.status).toBe('active');
    expect(undo.cashRefundPaisa).toBe(sale.plan.cashReceivedPaisa);
    expect(undo.movements[0].movementType).toBe('sale_return');
  });

  it('cart lines rebuild from sale items for last-sale edit', () => {
    const lines = cartLinesFromSaleItems([
      { productId: 'p-napa', quantityBaseUnits: 7, soldAs: 'piece' },
      { productId: 'p-napa', quantityBaseUnits: 20, soldAs: 'strip' },
      { productId: 'p-napa', quantityBaseUnits: 3, soldAs: 'piece' },
    ], [product()]);
    expect(lines).toEqual([
      { productId: 'p-napa', quantity: 10, unit: 'piece' },
      { productId: 'p-napa', quantity: 2, unit: 'strip' },
    ]);
  });
});
