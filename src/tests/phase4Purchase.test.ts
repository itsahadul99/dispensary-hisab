import { describe, expect, it } from 'vitest';
import {
  buildShoppingList,
  calculateSupplierBalances,
  planPurchase,
  planSupplierPayment,
  type PurchaseLineInput,
} from '../domain/purchasePlan';
import type { Batch, Product } from '../domain/types';

const asOf = new Date('2026-12-15T10:00:00+06:00');

function product(patch: Partial<Product> = {}): Product {
  return {
    id: 'p1', brandName: 'Napa', genericName: 'Paracetamol', strength: '500mg',
    dosageForm: 'Tablet', company: 'Beximco', baseUnit: 'piece',
    piecesPerStrip: 10, stripsPerBox: 10,
    defaultMrpPerStripPaisa: 1200, defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20, isAntibiotic: false,
    isPrescriptionOnly: false, isControlled: false, storageType: 'normal',
    aliases: ['nepa'], barcode: null, isActive: true,
    createdAt: '2026-12-15T00:00:00.000Z', updatedAt: '2026-12-15T00:00:00.000Z',
    ...patch,
  };
}

function line(patch: Partial<PurchaseLineInput> = {}): PurchaseLineInput {
  return {
    productId: 'p1', quantity: 10, unit: 'strip', freeQuantity: 0,
    lineTotalCostPaisa: 100000, expiryYearMonth: '2027-06', batchNumber: null,
    ...patch,
  };
}

describe('Phase 4 purchase plan', () => {
  it('acceptance 17: SR bill 20,000 paid 12,000 -> due 8,000, drawer -12,000, stock added', () => {
    const result = planPurchase([product()], [line({ lineTotalCostPaisa: 2000000 })], {
      sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 1200000, asOfDate: asOf,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.totalBillPaisa).toBe(2000000);
    expect(result.plan.duePaisa).toBe(800000);
    expect(result.plan.drawerCashChangePaisa).toBe(-1200000);
    expect(result.plan.supplierBalanceChangePaisa).toBe(800000);
    expect(result.plan.totalStockBaseUnitsAdded).toBe(100);
    expect(result.plan.status).toBe('completed');
  });

  it('acceptance 18: later payment 5,000 -> due 3,000, drawer -5,000', () => {
    const result = planSupplierPayment('s1', 800000, 500000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.balanceAfterPaisa).toBe(300000);
    expect(result.plan.drawerCashChangePaisa).toBe(-500000);
    expect(result.plan.isAdvance).toBe(false);
  });

  it('acceptance 19: due without supplier is blocked; fully cash without supplier saves', () => {
    const blocked = planPurchase([product()], [line()], {
      sourceType: 'self_purchase', supplierId: null, cashPaidPaisa: 50000, asOfDate: asOf,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toBe('SUPPLIER_REQUIRED_FOR_DUE');

    const cash = planPurchase([product()], [line()], {
      sourceType: 'self_purchase', supplierId: null, cashPaidPaisa: 100000, asOfDate: asOf,
    });
    expect(cash.ok).toBe(true);
    if (cash.ok) expect(cash.plan.duePaisa).toBe(0);
  });

  it('acceptance 20+21: no memo and no batch number save fine', () => {
    const result = planPurchase([product()], [line({ batchNumber: null })], {
      sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 100000,
      invoiceNumber: null, asOfDate: asOf,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.items[0].batchNumber).toBeNull();
      expect(result.plan.warningsBangla).toContain('মেমো নম্বর নাই');
    }
  });

  it('acceptance 22: missing or invalid expiry blocks save', () => {
    for (const expiryYearMonth of ['', '2027-13', 'June 2027']) {
      const result = planPurchase([product()], [line({ expiryYearMonth })], {
        sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 100000, asOfDate: asOf,
      });
      expect(result.ok).toBe(false);
    }
  });

  it('past expiry blocks; expiry within 30 days warns but saves', () => {
    const past = planPurchase([product()], [line({ expiryYearMonth: '2026-11' })], {
      sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 100000, asOfDate: asOf,
    });
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.reason).toBe('EXPIRY_PAST');

    const near = planPurchase([product()], [line({ expiryYearMonth: '2026-12' })], {
      sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 100000, asOfDate: asOf,
    });
    expect(near.ok).toBe(true);
    if (near.ok) {
      expect(near.plan.items[0].nearExpiryWarning).toBe(true);
      expect(near.plan.warningsBangla.some((w) => w.includes('মেয়াদ খুব কাছে'))).toBe(true);
    }
  });

  it('acceptance 23: bonus 10+1 strip for 1000 taka -> 11 strip, 90.91 taka/strip', () => {
    const result = planPurchase(
      [product()],
      [line({ quantity: 10, freeQuantity: 1, lineTotalCostPaisa: 100000 })],
      { sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 100000, asOfDate: asOf },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.items[0].totalBaseUnits).toBe(110);
    expect(result.plan.items[0].freeBaseUnits).toBe(10);
    expect(result.plan.items[0].effectiveCostPerStripPaisa).toBe(9091);
    expect(result.plan.items[0].looseBaseUnits).toBe(0);
  });

  it('acceptance 24: self-purchase transport expense reduces drawer, stock increases', () => {
    const result = planPurchase([product()], [line()], {
      sourceType: 'self_purchase', supplierId: null, cashPaidPaisa: 100000,
      transportExpensePaisa: 5000, asOfDate: asOf,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.drawerCashChangePaisa).toBe(-105000);
    expect(result.plan.totalStockBaseUnitsAdded).toBe(100);
    expect(result.plan.duePaisa).toBe(0);
  });

  it('acceptance 25: pending quick-receive records bill/cash/due, adds no stock', () => {
    const result = planPurchase([product()], [], {
      sourceType: 'sr_delivery', supplierId: 's1', totalBillPaisa: 2000000,
      cashPaidPaisa: 1200000, pendingEntry: true, asOfDate: asOf,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.status).toBe('pending_entry');
    expect(result.plan.totalStockBaseUnitsAdded).toBe(0);
    expect(result.plan.duePaisa).toBe(800000);
    expect(result.plan.drawerCashChangePaisa).toBe(-1200000);
  });

  it('overpaying creates supplier advance (negative due) and needs supplier', () => {
    const result = planPurchase([product()], [line()], {
      sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 120000, asOfDate: asOf,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plan.duePaisa).toBe(-20000);

    const noSupplier = planPurchase([product()], [line()], {
      sourceType: 'self_purchase', supplierId: null, cashPaidPaisa: 120000, asOfDate: asOf,
    });
    expect(noSupplier.ok).toBe(false);
  });

  it('loose piece purchase stays loose; box converts through strips', () => {
    const pieces = planPurchase(
      [product()],
      [line({ quantity: 7, unit: 'piece', lineTotalCostPaisa: 700 })],
      { sourceType: 'self_purchase', supplierId: null, cashPaidPaisa: 700, asOfDate: asOf },
    );
    expect(pieces.ok).toBe(true);
    if (pieces.ok) {
      expect(pieces.plan.items[0].totalBaseUnits).toBe(7);
      expect(pieces.plan.items[0].looseBaseUnits).toBe(7);
    }
    const box = planPurchase(
      [product()],
      [line({ quantity: 2, unit: 'box', lineTotalCostPaisa: 200000 })],
      { sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 200000, asOfDate: asOf },
    );
    expect(box.ok).toBe(true);
    if (box.ok) expect(box.plan.items[0].totalBaseUnits).toBe(200);
  });

  it('rejects zero quantity and negative cost', () => {
    for (const patch of [{ quantity: 0 }, { lineTotalCostPaisa: -1 }]) {
      const result = planPurchase([product()], [line(patch)], {
        sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 0, asOfDate: asOf,
      });
      expect(result.ok).toBe(false);
    }
  });
});

describe('Phase 4 supplier balances + shopping list', () => {
  it('balance = opening + due - payments; oldest due sorts first', () => {
    const rows = calculateSupplierBalances(
      [
        { id: 's-new', name: 'New SR', openingDuePaisa: 0 },
        { id: 's-old', name: 'Old SR', openingDuePaisa: 10000 },
        { id: 's-clear', name: 'Clear Shop', openingDuePaisa: 0 },
      ],
      [
        { supplierId: 's-new', balanceDeltaPaisa: 800000, createdAt: '2026-12-14T10:00:00Z' },
        { supplierId: 's-old', balanceDeltaPaisa: 50000, createdAt: '2026-12-01T10:00:00Z' },
        { supplierId: 's-old', balanceDeltaPaisa: -20000, createdAt: '2026-12-10T10:00:00Z' },
      ],
    );
    expect(rows.map((r) => r.supplierId)).toEqual(['s-old', 's-new', 's-clear']);
    expect(rows[0].balancePaisa).toBe(40000);
    expect(rows[1].balancePaisa).toBe(800000);
    expect(rows[2].balancePaisa).toBe(0);
  });

  it('low-stock auto-appears with strip suggestion and estimated cost; manual merges', () => {
    const batch: Batch = {
      id: 'b1', productId: 'p1', supplierId: null, batchNumber: null,
      expiryYearMonth: '2027-06', mrpPerStripPaisa: 1200, mrpPerBaseUnitPaisa: 120,
      costPerBaseUnitPaisa: 90, totalCostRemainingPaisa: 450, originalQuantityBaseUnits: 50,
      quantityBaseUnits: 5, looseQuantityBaseUnits: 5, status: 'active',
      purchaseId: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
    };
    const entries = buildShoppingList(
      [product(), product({ id: 'p2', brandName: 'Seclo' })],
      [batch, { ...batch, id: 'b2', productId: 'p2', quantityBaseUnits: 500, looseQuantityBaseUnits: 0 }],
      [{ id: 'm1', productId: 'p2', targetQuantityBaseUnits: 100 }],
      new Map([['p1', 90]]),
    );
    const napa = entries.find((e) => e.productId === 'p1');
    const seclo = entries.find((e) => e.productId === 'p2');
    expect(napa?.source).toBe('low_stock');
    expect(napa?.suggestedQuantityBaseUnits).toBe(35);
    expect(napa?.suggestedStrips).toBe(4);
    expect(napa?.estimatedCostPaisa).toBe(3150);
    expect(seclo?.source).toBe('manual');
    expect(seclo?.suggestedQuantityBaseUnits).toBe(100);
  });
});
