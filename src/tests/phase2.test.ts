import { describe, expect, it } from 'vitest';
import { demoProducts } from '../db/seed';
import { allocateBatchCostPaisa } from '../domain/saleAllocation';
import { searchProducts } from '../domain/search';
import type { Batch } from '../domain/types';

describe('Phase 2 catalog/search/cost', () => {
  it('seed has at least 30 demo products with varied units', () => {
    const products = demoProducts();
    expect(products.length).toBeGreaterThanOrEqual(30);
    expect(products.every((p) => p.isDemo)).toBe(true);
    expect(new Set(products.map((p) => p.baseUnit)).size).toBeGreaterThanOrEqual(5);
  });
  it('Banglish alias and generic search find medicine', () => {
    const products = demoProducts();
    expect(searchProducts(products, 'nepa')[0]?.brandName).toBe('Napa');
    expect(searchProducts(products, 'paracitamol').length).toBeGreaterThan(0);
    expect(searchProducts(products, 'siklo')[0]?.brandName).toBe('Seclo');
    expect(searchProducts(products, 'omeprazole')[0]?.brandName).toBe('Seclo');
  });
  it('exact batch cost allocation does not drift', () => {
    const batch = {
      quantityBaseUnits: 110, totalCostRemainingPaisa: 100000, costPerBaseUnitPaisa: 909,
    } as Batch;
    let remaining = batch.totalCostRemainingPaisa!;
    let qty = batch.quantityBaseUnits;
    let allocated = 0;
    for (const take of [3, 7, 10, 90]) {
      const res = allocateBatchCostPaisa({ ...batch, quantityBaseUnits: qty, totalCostRemainingPaisa: remaining }, take);
      allocated += res.costTotalPaisa!;
      remaining = res.newTotalCostRemainingPaisa!;
      qty -= take;
    }
    expect(allocated).toBe(100000);
    expect(remaining).toBe(0);
  });
});
