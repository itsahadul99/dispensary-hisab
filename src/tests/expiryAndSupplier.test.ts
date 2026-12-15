import { describe, expect, it } from 'vitest';
import {
  evaluateExpiry,
  getDaysUntilExpiry,
  isBatchExpired,
  isValidExpiryYearMonth,
} from '../domain/expiry';
import {
  calculatePurchaseLineCost,
  calculateSupplierBalancePaisa,
  evaluatePurchasePayment,
} from '../domain/supplierDue';
import { formatStockDisplay } from '../domain/units';

describe('Expiry, Units & Supplier Due Domain Math', () => {
  it('treats expiry YYYY-MM as end of month and classifies 30/90 day thresholds', () => {
    expect(isValidExpiryYearMonth('2027-03')).toBe(true);
    expect(isValidExpiryYearMonth('2027-13')).toBe(false);

    const asOf = new Date('2026-12-15T00:00:00.000Z');
    expect(isBatchExpired('2026-11', asOf)).toBe(true);
    expect(isBatchExpired('2026-12', asOf)).toBe(false); // end of Dec 2026
    expect(getDaysUntilExpiry('2026-12', asOf)).toBe(16);

    expect(evaluateExpiry('2026-11', asOf).severity).toBe('expired');
    expect(evaluateExpiry('2026-12', asOf).severity).toBe('critical_30');
    expect(evaluateExpiry('2027-02', asOf).severity).toBe('warning_90');
    expect(evaluateExpiry('2027-06', asOf).severity).toBe('safe');
  });

  it('23. Bonus: buy 10 strip, free 1 strip, cost 1000 taka -> 11 strip, 90.91 taka/strip', () => {
    const res = calculatePurchaseLineCost({
      pack: { baseUnit: 'piece', piecesPerStrip: 10, stripsPerBox: 10 },
      paidQuantity: 10,
      paidUnit: 'strip',
      freeQuantity: 1,
      freeUnit: 'strip',
      lineTotalCostPaisa: 100000, // 1000.00 taka
    });

    expect(res.paidBaseUnits).toBe(100);
    expect(res.freeBaseUnits).toBe(10);
    expect(res.totalBaseUnits).toBe(110);
    expect(res.effectiveCostPerStripPaisa).toBe(9091); // 90.91 taka
    expect(res.costPerBaseUnitPaisa).toBe(909);
    expect(res.isFreeSample).toBe(false);
  });

  it('17-19. Supplier due: bill 20,000 paid 12,000 -> due 8,000; pay 5,000 -> due 3,000; blocks due without supplier', () => {
    const noSupplierWithDue = evaluatePurchasePayment(2000000, 1200000, null);
    expect(noSupplierWithDue.ok).toBe(false);

    const srPurchase = evaluatePurchasePayment(2000000, 1200000, 'sup-beximco');
    expect(srPurchase.ok).toBe(true);
    if (srPurchase.ok) {
      expect(srPurchase.duePaisa).toBe(800000);
    }

    const balanceAfterPayment = calculateSupplierBalancePaisa([
      { type: 'purchase', amountPaisa: 2000000 },
      { type: 'payment', amountPaisa: 1200000 },
      { type: 'payment', amountPaisa: 500000 },
    ]);
    expect(balanceAfterPayment).toBe(300000); // 3,000.00 taka
  });

  it('keeps returned loose pieces as loose rather than turning into sealed strips (Section 8.1)', () => {
    // Example: 1 strip (10) + 12 loose pieces = 22 total
    const display = formatStockDisplay(22, 12, 10, 'piece');
    expect(display.sealedStrips).toBe(1);
    expect(display.looseUnits).toBe(12);
    expect(display.label).toBe('1 strip + 12 piece');
  });
});
