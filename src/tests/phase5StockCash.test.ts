import { describe, expect, it } from 'vitest';
import {
  APP_SCREENS,
  isValidScreenHash,
  parseHashToScreen,
  screenToHash,
} from '../app/hashRoute';
import {
  countNotesToPaisa,
  nextBusinessDate,
  planDayClose,
  planManualCashEntry,
  summarizeCashLedger,
} from '../domain/cashLedger';
import {
  bucketExpiryEntries,
  buildBatchHealthEntries,
  classifyBatchHealth,
  quarantineActionFor,
} from '../domain/stockHealth';
import type { Batch, Product } from '../domain/types';

describe('Hash routing: refresh keeps the screen', () => {
  it('round-trips every screen through its hash', () => {
    for (const screen of APP_SCREENS) {
      expect(parseHashToScreen(screenToHash(screen))).toBe(screen);
      expect(isValidScreenHash(screenToHash(screen))).toBe(true);
    }
    expect(screenToHash('sale')).toBe('#/sale');
    expect(parseHashToScreen('#/cash')).toBe('cash');
    expect(parseHashToScreen('#stock')).toBe('stock');
  });

  it('falls back to home for empty or invalid hash', () => {
    expect(parseHashToScreen('')).toBe('home');
    expect(parseHashToScreen('#')).toBe('home');
    expect(parseHashToScreen('#/unknown-page')).toBe('home');
    expect(isValidScreenHash('#/unknown-page')).toBe(false);
    expect(isValidScreenHash('')).toBe(false);
  });
});

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', brandName: 'Napa', genericName: 'Paracetamol', strength: '500 mg',
    dosageForm: 'Tablet', company: 'Beximco', baseUnit: 'piece', piecesPerStrip: 10,
    stripsPerBox: 10, defaultMrpPerStripPaisa: 1200, defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20, isAntibiotic: false, isPrescriptionOnly: false,
    isControlled: false, storageType: 'normal', aliases: [], isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: 'b1', productId: 'p1', supplierId: 's1', batchNumber: 'B-1',
    expiryYearMonth: '2027-06', mrpPerStripPaisa: 1200, mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 90, totalCostRemainingPaisa: 9000,
    quantityBaseUnits: 100, looseQuantityBaseUnits: 0, status: 'active',
    purchaseId: null, createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const AS_OF = new Date('2026-12-15T10:00:00+06:00');

describe('Phase 5 stock health: expiry, quarantine, low stock', () => {
  it('classifies expired / 30 / 90 / safe / unknown expiry', () => {
    expect(classifyBatchHealth(batch({ expiryYearMonth: '2026-11' }), AS_OF).healthClass).toBe('expired');
    expect(classifyBatchHealth(batch({ expiryYearMonth: '2026-12' }), AS_OF).healthClass).toBe('critical_30');
    expect(classifyBatchHealth(batch({ expiryYearMonth: '2027-02' }), AS_OF).healthClass).toBe('warning_90');
    expect(classifyBatchHealth(batch({ expiryYearMonth: '2027-12' }), AS_OF).healthClass).toBe('safe');
    expect(classifyBatchHealth(batch({ expiryYearMonth: '' }), AS_OF)).toEqual({
      healthClass: 'unknown_expiry', daysRemaining: null,
    });
  });

  it('35. Near-expiry 30/60/90 lists carry cost value; expired stays listed', () => {
    const entries = buildBatchHealthEntries(
      [product()],
      [
        batch({ id: 'b-exp', expiryYearMonth: '2026-11', totalCostRemainingPaisa: 5000 }),
        batch({ id: 'b-30', expiryYearMonth: '2026-12', totalCostRemainingPaisa: 3000 }),
        batch({ id: 'b-60', expiryYearMonth: '2027-01', totalCostRemainingPaisa: 2000 }),
        batch({ id: 'b-90', expiryYearMonth: '2027-02', totalCostRemainingPaisa: 1000 }),
        batch({ id: 'b-safe', expiryYearMonth: '2027-12', totalCostRemainingPaisa: 9000 }),
        batch({ id: 'b-unknown', expiryYearMonth: '', status: 'quarantined', totalCostRemainingPaisa: 700 }),
      ],
      new Map([['s1', 'Square SR']]),
      AS_OF,
    );
    const buckets = bucketExpiryEntries(entries);
    expect(buckets.within30.map((e) => e.batch.id)).toEqual(['b-30']);
    expect(buckets.within60.map((e) => e.batch.id)).toEqual(['b-30', 'b-60']);
    expect(buckets.within90.map((e) => e.batch.id)).toEqual(['b-30', 'b-60', 'b-90']);
    expect(buckets.nearExpiryValuePaisa).toBe(6000);
    expect(buckets.expired.map((e) => e.batch.id)).toEqual(['b-exp']);
    expect(buckets.expiredValuePaisa).toBe(5000);
    expect(buckets.expired[0].supplierName).toBe('Square SR');
    expect(buckets.unknownExpiry.map((e) => e.batch.id)).toEqual(['b-unknown']);
  });

  it('expired active batch needs quarantine; quarantined expired can be destroyed; unknown needs expiry fix', () => {
    const entries = buildBatchHealthEntries(
      [product()],
      [
        batch({ id: 'b1', expiryYearMonth: '2026-11', status: 'active' }),
        batch({ id: 'b2', expiryYearMonth: '2026-11', status: 'quarantined' }),
        batch({ id: 'b3', expiryYearMonth: '', status: 'quarantined' }),
        batch({ id: 'b4', expiryYearMonth: '2027-12', status: 'active' }),
      ],
      new Map(),
      AS_OF,
    );
    const byId = new Map(entries.map((e) => [e.batch.id, e]));
    expect(quarantineActionFor(byId.get('b1')!)).toBe('quarantine');
    expect(quarantineActionFor(byId.get('b2')!)).toBe('destroy');
    expect(quarantineActionFor(byId.get('b3')!)).toBe('fix_expiry');
    expect(quarantineActionFor(byId.get('b4')!)).toBe('none');
  });
});

describe('Phase 5 cash: expense, owner in/out, day-close', () => {
  it('31. Full expected-cash formula with every component', () => {
    const summary = summarizeCashLedger([
      { type: 'opening_cash', amountPaisa: 200000 },
      { type: 'cash_sale', amountPaisa: 1435000 },
      { type: 'customer_baki_payment', amountPaisa: 50000 },
      { type: 'supplier_cash_return', amountPaisa: 20000 },
      { type: 'owner_gave_cash', amountPaisa: 100000 },
      { type: 'supplier_payment', amountPaisa: -600000 },
      { type: 'shop_expense', amountPaisa: -30000 },
      { type: 'owner_took_cash', amountPaisa: -500000 },
      { type: 'customer_refund', amountPaisa: -10000 },
    ]);
    // 2000+14350+500+200+1000-6000-300-5000-100 = 6650 taka
    expect(summary.expectedCashPaisa).toBe(665000);
  });

  it('expense and owner in/out plans sign correctly and move expected cash', () => {
    const expense = planManualCashEntry('shop_expense', 30000, 'চা/নাস্তা');
    const ownerOut = planManualCashEntry('owner_took_cash', 500000);
    const ownerIn = planManualCashEntry('owner_gave_cash', 100000, '  ');
    expect(expense).toEqual({ type: 'shop_expense', amountPaisa: -30000, note: 'চা/নাস্তা' });
    expect(ownerOut.amountPaisa).toBe(-500000);
    expect(ownerIn).toEqual({ type: 'owner_gave_cash', amountPaisa: 100000, note: null });

    const summary = summarizeCashLedger([
      { type: 'opening_cash', amountPaisa: 200000 },
      expense, ownerOut, ownerIn,
    ]);
    expect(summary.shopExpensesPaisa).toBe(30000);
    expect(summary.ownerTookCashPaisa).toBe(500000);
    expect(summary.ownerGaveCashPaisa).toBe(100000);
    expect(summary.expectedCashPaisa).toBe(200000 - 30000 - 500000 + 100000);

    expect(() => planManualCashEntry('shop_expense', 0)).toThrow();
    expect(() => planManualCashEntry('owner_took_cash', -100)).toThrow();
    expect(() => planManualCashEntry('shop_expense', 10.5)).toThrow();
  });

  it('32. Day-close: note counting, difference needs reason, counted becomes next opening', () => {
    const summary = summarizeCashLedger([
      { type: 'opening_cash', amountPaisa: 200000 },
      { type: 'cash_sale', amountPaisa: 1435000 },
      { type: 'supplier_payment', amountPaisa: -600000 },
      { type: 'shop_expense', amountPaisa: -30000 },
      { type: 'owner_took_cash', amountPaisa: -500000 },
    ]);
    expect(summary.expectedCashPaisa).toBe(505000);

    const counted = countNotesToPaisa({ 1000: 3, 500: 4, 50: 1 });
    const exact = planDayClose(summary, counted);
    expect(exact.differencePaisa).toBe(0);
    expect(exact.adjustmentPaisa).toBe(0);
    expect(exact.nextOpeningPaisa).toBe(505000);

    expect(() => planDayClose(summary, 500000)).toThrow('কারণ');
    const short = planDayClose(summary, 500000, 'খরচ লেখা হয়নি');
    expect(short.differencePaisa).toBe(-5000);
    expect(short.adjustmentPaisa).toBe(-5000);
    expect(short.reason).toBe('খরচ লেখা হয়নি');
    expect(short.nextOpeningPaisa).toBe(500000);

    // After the adjustment event, expected cash matches the counted drawer.
    const after = summarizeCashLedger([
      { type: 'opening_cash', amountPaisa: 200000 },
      { type: 'cash_sale', amountPaisa: 1435000 },
      { type: 'supplier_payment', amountPaisa: -600000 },
      { type: 'shop_expense', amountPaisa: -30000 },
      { type: 'owner_took_cash', amountPaisa: -500000 },
      { type: 'cash_difference_adjustment', amountPaisa: short.adjustmentPaisa },
    ]);
    expect(after.expectedCashPaisa).toBe(500000);
  });

  it('next business date rolls over month and year', () => {
    expect(nextBusinessDate('2026-12-15')).toBe('2026-12-16');
    expect(nextBusinessDate('2026-12-31')).toBe('2027-01-01');
    expect(nextBusinessDate('2026-02-28')).toBe('2026-03-01');
  });
});
