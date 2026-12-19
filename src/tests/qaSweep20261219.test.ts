import { describe, expect, it } from 'vitest';
import { summarizeProductStock } from '../domain/expiry';
import { formatTaka } from '../domain/money';
import { planPurchase, supplierTotals } from '../domain/purchasePlan';
import {
  estimateCartLinePaisa,
  saleConfirmationReasons,
  shortCartLines,
} from '../domain/saleCart';
import type { Batch, Product } from '../domain/types';
import { formatStockDisplay } from '../domain/units';
import { createTranslator } from '../i18n/translator';
import { EN } from '../i18n/en';
import { addShop, parseRegistry, setActiveShopLang, loadRegistry } from '../platform/shopRegistry';

const asOf = new Date('2026-12-19T10:00:00+06:00');

function product(patch: Partial<Product> = {}): Product {
  return {
    id: 'p1', brandName: 'Napa', genericName: 'Paracetamol', strength: '500mg',
    dosageForm: 'Tablet', company: 'Beximco', baseUnit: 'piece',
    piecesPerStrip: 10, stripsPerBox: 10,
    defaultMrpPerStripPaisa: 1200, defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20, isAntibiotic: false,
    isPrescriptionOnly: false, isControlled: false, storageType: 'normal',
    aliases: [], barcode: null, isActive: true,
    createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z',
    ...patch,
  };
}

function batch(patch: Partial<Batch> = {}): Batch {
  return {
    id: 'b1', productId: 'p1', batchNumber: null, expiryYearMonth: '2027-06',
    quantityBaseUnits: 50, looseQuantityBaseUnits: 5,
    costPerBaseUnitPaisa: 100, mrpPerStripPaisa: 1200,
    status: 'active', supplierId: 's1', purchaseId: null,
    receivedAt: '2026-12-19T00:00:00.000Z',
    createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z',
    ...patch,
  } as Batch;
}

describe('QA sweep 2026-12-19', () => {
  it('quarantined-only stock is not sellable and blocks with quarantine reason', () => {
    const s = summarizeProductStock(
      [batch({ expiryYearMonth: '', status: 'quarantined', quantityBaseUnits: 10 })],
      asOf,
    );
    expect(s.sellableBaseUnits).toBe(0);
    expect(s.quarantinedBaseUnits).toBe(10);
    expect(s.block).toBe('quarantine_only');
  });

  it('expired-only stock blocks as expired; mixed stock counts sellable only', () => {
    const expired = summarizeProductStock(
      [batch({ expiryYearMonth: '2026-11', quantityBaseUnits: 20 })],
      asOf,
    );
    expect(expired.sellableBaseUnits).toBe(0);
    expect(expired.expiredBaseUnits).toBe(20);
    expect(expired.block).toBe('expired_only');

    const mixed = summarizeProductStock(
      [
        batch({ id: 'a', quantityBaseUnits: 50, looseQuantityBaseUnits: 5 }),
        batch({ id: 'b', expiryYearMonth: '', status: 'quarantined', quantityBaseUnits: 10 }),
        batch({ id: 'c', expiryYearMonth: '2026-11', quantityBaseUnits: 20 }),
      ],
      asOf,
    );
    expect(mixed.sellableBaseUnits).toBe(50);
    expect(mixed.looseSellableBaseUnits).toBe(5);
    expect(mixed.quarantinedBaseUnits).toBe(10);
    expect(mixed.expiredBaseUnits).toBe(20);
    expect(mixed.block).toBeNull();
  });

  it('formatTaka groups thousands, hides zero paisa, keeps paisa and minus', () => {
    expect(formatTaka(18600)).toBe('৳186');
    expect(formatTaka(188000)).toBe('৳1,880');
    expect(formatTaka(182)).toBe('৳1.82');
    expect(formatTaka(-116582)).toBe('-৳1,165.82');
    expect(formatTaka(10000000)).toBe('৳1,00,000');
  });

  it('discount confirm threshold: >=10% or >=৳100, small discount stays one-tap', () => {
    expect(saleConfirmationReasons({ stockMismatch: false, highDiscountWarning: false, discountPaisa: 500, subtotalPaisa: 10000 })).toEqual([]);
    expect(saleConfirmationReasons({ stockMismatch: false, highDiscountWarning: false, discountPaisa: 1000, subtotalPaisa: 10000 })).toContain('high_discount');
    expect(saleConfirmationReasons({ stockMismatch: false, highDiscountWarning: false, discountPaisa: 10000, subtotalPaisa: 1000000 })).toContain('high_discount');
  });

  it('estimateCartLinePaisa prices a line at MRP even when plan is blocked', () => {
    expect(estimateCartLinePaisa(product(), { productId: 'p1', quantity: 1, unit: 'strip' })).toBe(1200);
    expect(estimateCartLinePaisa(product(), { productId: 'p1', quantity: 3, unit: 'piece' })).toBe(360);
  });

  it('shortCartLines names only the actually-short lines', () => {
    const p2 = product({ id: 'p2', brandName: 'Seclo' });
    const short = shortCartLines(
      [product(), p2],
      [batch({ quantityBaseUnits: 50 }), batch({ id: 'b2', productId: 'p2', quantityBaseUnits: 5 })],
      [
        { productId: 'p1', quantity: 2, unit: 'strip' },
        { productId: 'p2', quantity: 10, unit: 'piece' },
      ],
      asOf,
    );
    expect(short).toHaveLength(1);
    expect(short[0].productId).toBe('p2');
    expect(short[0].requestedBaseUnits).toBe(10);
    expect(short[0].availableBaseUnits).toBe(5);
  });

  it('supplierTotals keeps gross due, advance and net separate', () => {
    const t = supplierTotals([
      { balancePaisa: 6000 },
      { balancePaisa: 4000 },
      { balancePaisa: -2500 },
      { balancePaisa: 0 },
    ]);
    expect(t.grossDuePaisa).toBe(10000);
    expect(t.dueCount).toBe(2);
    expect(t.advancePaisa).toBe(2500);
    expect(t.advanceCount).toBe(1);
    expect(t.netDuePaisa).toBe(7500);
  });

  it('zero-price purchase line warns it must be confirmed free/sample', () => {
    const result = planPurchase(
      [product()],
      [{ productId: 'p1', quantity: 1, unit: 'strip', freeQuantity: 0, lineTotalCostPaisa: 0, expiryYearMonth: '2027-06', batchNumber: null }],
      { sourceType: 'sr_delivery', supplierId: 's1', cashPaidPaisa: 0, asOfDate: asOf },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.warningsBangla.join(' ')).toContain('দাম ০');
    }
  });

  it('stock label uses Bangla units and translates compound labels', () => {
    expect(formatStockDisplay(22, 12, 10, 'piece').label).toBe('1 স্ট্রিপ + 12 পিস');
    expect(formatStockDisplay(12, 12, 1, 'bottle').label).toBe('12 বোতল');
    const tr = createTranslator(EN);
    expect(tr.translate('1 স্ট্রিপ + 12 পিস')).toBe('1 Strip + 12 Pieces');
    expect(tr.translate('1টি বিক্রি')).not.toContain('1 sales');
  });

  it('language is remembered per shop and inherited by new shops', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    setActiveShopLang('en', storage);
    expect(loadRegistry(storage).shops[0].lang).toBe('en');
    const shop = addShop({ name: 'New' }, storage);
    expect(shop.lang).toBe('en');
    expect(parseRegistry(store.get('hisab.shops.v1') ?? null).shops[1].lang).toBe('en');
  });
});
