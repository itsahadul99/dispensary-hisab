import { describe, expect, it } from 'vitest';
import { allocateSale } from '../domain/saleAllocation';
import type { Batch, Product } from '../domain/types';
import { formatStockDisplay } from '../domain/units';

const NAPA_TABLET: Product = {
  id: 'napa-500',
  brandName: 'Napa',
  genericName: 'Paracetamol',
  strength: '500 mg',
  dosageForm: 'Tablet',
  company: 'Beximco',
  baseUnit: 'piece',
  piecesPerStrip: 10,
  stripsPerBox: 10,
  defaultMrpPerStripPaisa: 1200,
  defaultMrpPerBaseUnitPaisa: 120,
  lowStockThresholdBaseUnits: 50,
  isAntibiotic: false,
  isPrescriptionOnly: false,
  isControlled: false,
  storageType: 'normal',
  aliases: ['nepa'],
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SYRUP_BOTTLE: Product = {
  ...NAPA_TABLET,
  id: 'napa-syrup',
  dosageForm: 'Syrup',
  baseUnit: 'bottle',
  piecesPerStrip: 1,
  stripsPerBox: 12,
  defaultMrpPerStripPaisa: null,
  defaultMrpPerBaseUnitPaisa: 3500,
};

function makeBatch(overrides: Partial<Batch>): Batch {
  return {
    id: 'batch-1',
    productId: 'napa-500',
    supplierId: 'sup-1',
    batchNumber: 'B1',
    expiryYearMonth: '2027-06',
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 100,
    quantityBaseUnits: 120,
    looseQuantityBaseUnits: 0,
    status: 'active',
    purchaseId: 'p-1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const AS_OF = new Date('2026-12-15T00:00:00.000Z');

describe('Sale allocation & cut-strip math (Section 9 & 20)', () => {
  it('1. 12 strip, 0 loose, sell 3 piece -> 11 strip + 7 loose, total 117 piece', () => {
    const batch = makeBatch({ quantityBaseUnits: 120, looseQuantityBaseUnits: 0 });
    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 3,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.allocations).toHaveLength(1);
    const alloc = res.allocations[0];
    expect(alloc.newTotalBaseUnits).toBe(117);
    expect(alloc.newLooseBaseUnits).toBe(7);
    expect(alloc.stripsOpened).toBe(1);
    expect(formatStockDisplay(alloc.newTotalBaseUnits, alloc.newLooseBaseUnits, 10, 'piece').label).toBe(
      '11 strip + 7 piece',
    );
  });

  it('2. 11 strip + 7 loose, sell 5 piece -> 11 strip + 2 loose', () => {
    const batch = makeBatch({ quantityBaseUnits: 117, looseQuantityBaseUnits: 7 });
    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 5,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const alloc = res.allocations[0];
    expect(alloc.newTotalBaseUnits).toBe(112);
    expect(alloc.newLooseBaseUnits).toBe(2);
    expect(alloc.stripsOpened).toBe(0);
    expect(formatStockDisplay(alloc.newTotalBaseUnits, alloc.newLooseBaseUnits, 10, 'piece').label).toBe(
      '11 strip + 2 piece',
    );
  });

  it('3. 11 strip + 2 loose, sell 5 piece -> 10 strip + 7 loose', () => {
    const batch = makeBatch({ quantityBaseUnits: 112, looseQuantityBaseUnits: 2 });
    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 5,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const alloc = res.allocations[0];
    expect(alloc.newTotalBaseUnits).toBe(107);
    expect(alloc.newLooseBaseUnits).toBe(7);
    expect(alloc.stripsOpened).toBe(1);
    expect(formatStockDisplay(alloc.newTotalBaseUnits, alloc.newLooseBaseUnits, 10, 'piece').label).toBe(
      '10 strip + 7 piece',
    );
  });

  it('4. Sell 1 sealed strip when loose exists -> sealed strip decreases, loose unchanged', () => {
    const batch = makeBatch({ quantityBaseUnits: 117, looseQuantityBaseUnits: 7 });
    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 1,
      unit: 'strip',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const alloc = res.allocations[0];
    expect(alloc.newTotalBaseUnits).toBe(107);
    expect(alloc.newLooseBaseUnits).toBe(7);
    expect(alloc.usedLooseFallback).toBe(false);
    expect(formatStockDisplay(alloc.newTotalBaseUnits, alloc.newLooseBaseUnits, 10, 'piece').label).toBe(
      '10 strip + 7 piece',
    );
  });

  it('warns on strip sale when no sealed strip exists but loose pieces are enough, and allows after confirm', () => {
    const batch = makeBatch({ quantityBaseUnits: 10, looseQuantityBaseUnits: 10 });
    const blocked = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 1,
      unit: 'strip',
      asOfDate: AS_OF,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('CONFIRM_LOOSE_FOR_STRIP');
      expect(blocked.messageBangla).toBe('সিল করা স্ট্রিপ নাই, খোলা পিস আছে');
    }

    const confirmed = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 1,
      unit: 'strip',
      asOfDate: AS_OF,
      allowLooseForSealedUnit: true,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.usedLooseForSealedUnit).toBe(true);
      expect(confirmed.allocations[0].newTotalBaseUnits).toBe(0);
      expect(confirmed.allocations[0].newLooseBaseUnits).toBe(0);
    }
  });

  it('5. Sell 1 box -> stock decreases by strips_per_box * pieces_per_strip', () => {
    const batch = makeBatch({ quantityBaseUnits: 255, looseQuantityBaseUnits: 5 });
    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 1,
      unit: 'box',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.requestedBaseUnits).toBe(100);
    expect(res.allocations[0].newTotalBaseUnits).toBe(155);
    expect(res.allocations[0].newLooseBaseUnits).toBe(5);
  });

  it('6. Multi-batch FEFO sale uses earliest expiry first (Section 9.7 example)', () => {
    const batchA = makeBatch({
      id: 'batch-a',
      expiryYearMonth: '2027-03',
      quantityBaseUnits: 24, // 2 strip + 4 loose
      looseQuantityBaseUnits: 4,
      mrpPerStripPaisa: 1200,
      costPerBaseUnitPaisa: 100,
    });
    const batchB = makeBatch({
      id: 'batch-b',
      expiryYearMonth: '2027-12',
      quantityBaseUnits: 100, // 10 strip
      looseQuantityBaseUnits: 0,
      mrpPerStripPaisa: 1400, // newer MRP
      costPerBaseUnitPaisa: 115,
    });

    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [batchB, batchA], // deliberately unsorted input
      quantity: 30,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.allocations).toHaveLength(2);
    expect(res.allocations[0].batchId).toBe('batch-a');
    expect(res.allocations[0].quantityBaseUnits).toBe(24);
    expect(res.allocations[0].newTotalBaseUnits).toBe(0);
    expect(res.allocations[0].mrpTotalPaisa).toBe(2880); // 24 * 120

    expect(res.allocations[1].batchId).toBe('batch-b');
    expect(res.allocations[1].quantityBaseUnits).toBe(6);
    expect(res.allocations[1].newTotalBaseUnits).toBe(94);
    expect(res.allocations[1].newLooseBaseUnits).toBe(4);
    expect(res.allocations[1].mrpTotalPaisa).toBe(840); // 6 * 140

    expect(res.totalMrpPaisa).toBe(2880 + 840);
    expect(res.totalCostPaisa).toBe(24 * 100 + 6 * 115);
  });

  it('7. Expired batch cannot be sold', () => {
    const expiredBatch = makeBatch({
      id: 'batch-exp',
      expiryYearMonth: '2026-11', // expired before 2026-12-15
      quantityBaseUnits: 50,
    });

    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [expiredBatch],
      quantity: 2,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('EXPIRED_STOCK_ONLY');
      expect(res.messageBangla).toBe('মেয়াদ শেষ, বিক্রি হবে না');
    }
  });

  it('8. Near-expiry batch sells before later expiry batch, and loose-first within same expiry', () => {
    const nearExpiry = makeBatch({
      id: 'batch-near',
      expiryYearMonth: '2027-01', // ~16 days from 2026-12-15
      quantityBaseUnits: 10,
      looseQuantityBaseUnits: 0,
    });
    const laterSameExpiryWithLoose = makeBatch({
      id: 'batch-later-loose',
      expiryYearMonth: '2027-06',
      quantityBaseUnits: 20,
      looseQuantityBaseUnits: 3,
      createdAt: '2026-12-05T00:00:00.000Z',
    });
    const laterSameExpirySealed = makeBatch({
      id: 'batch-later-sealed',
      expiryYearMonth: '2027-06',
      quantityBaseUnits: 20,
      looseQuantityBaseUnits: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    const res = allocateSale({
      product: NAPA_TABLET,
      batches: [laterSameExpirySealed, laterSameExpiryWithLoose, nearExpiry],
      quantity: 12,
      unit: 'piece',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.allocations[0].batchId).toBe('batch-near');
    expect(res.allocations[0].quantityBaseUnits).toBe(10);
    // Same expiry 2027-06: batch with loose pieces wins over sealed even if created later
    expect(res.allocations[1].batchId).toBe('batch-later-loose');
    expect(res.allocations[1].quantityBaseUnits).toBe(2);
    expect(res.allocations[1].newLooseBaseUnits).toBe(1);
  });

  it('9. Stock not enough warns first, and with owner confirm records stockMismatch', () => {
    const batch = makeBatch({ quantityBaseUnits: 2, looseQuantityBaseUnits: 2 });

    const warningRes = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 5,
      unit: 'piece',
      asOfDate: AS_OF,
    });
    expect(warningRes.ok).toBe(false);
    if (!warningRes.ok) {
      expect(warningRes.reason).toBe('INSUFFICIENT_STOCK');
      expect(warningRes.messageBangla).toBe('সিস্টেমে স্টক কম আছে');
      expect(warningRes.shortageBaseUnits).toBe(3);
    }

    const overrideRes = allocateSale({
      product: NAPA_TABLET,
      batches: [batch],
      quantity: 5,
      unit: 'piece',
      asOfDate: AS_OF,
      allowInsufficientStockOverride: true,
    });
    expect(overrideRes.ok).toBe(true);
    if (!overrideRes.ok) return;
    expect(overrideRes.stockMismatch).toBe(true);
    expect(overrideRes.shortageBaseUnits).toBe(3);
    expect(overrideRes.allocatedFromBatchesBaseUnits).toBe(2);
    expect(overrideRes.totalMrpPaisa).toBe(5 * 120);
    expect(overrideRes.movements).toHaveLength(2);
    expect(overrideRes.movements[1].batchId).toBeNull();
    expect(overrideRes.movements[1].quantityChangeBaseUnits).toBe(-3);
    expect(overrideRes.movements[1].reason).toBe('stock_mismatch_override');
  });

  it('disables loose-piece logic for bottle/syrup products (piecesPerStrip = 1)', () => {
    const bottleBatch = makeBatch({
      id: 'syrup-1',
      productId: 'napa-syrup',
      mrpPerStripPaisa: null,
      mrpPerBaseUnitPaisa: 3500,
      costPerBaseUnitPaisa: 3000,
      quantityBaseUnits: 8,
      looseQuantityBaseUnits: 0,
    });

    const res = allocateSale({
      product: SYRUP_BOTTLE,
      batches: [bottleBatch],
      quantity: 2,
      unit: 'base_unit',
      asOfDate: AS_OF,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.allocations[0].newTotalBaseUnits).toBe(6);
    expect(res.allocations[0].newLooseBaseUnits).toBe(0);
    expect(res.totalMrpPaisa).toBe(7000);
    expect(formatStockDisplay(6, 0, 1, 'bottle').label).toBe('6 bottle');
  });
});
