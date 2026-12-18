import { describe, expect, it } from "vitest";
import { planSupplierReturn } from "../domain/supplierReturn";
import type { Batch } from "../domain/types";
import { buildBackup, parseBackup, serializeBackup } from "../sync/exportImport";

function batch(patch: Partial<Batch> = {}): Batch {
  return {
    id: "b1",
    productId: "p1",
    supplierId: "s1",
    batchNumber: null,
    expiryYearMonth: "2027-01",
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 100,
    totalCostRemainingPaisa: 10000,
    quantityBaseUnits: 100,
    looseQuantityBaseUnits: 7,
    status: "active",
    purchaseId: "pur1",
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
    ...patch,
  };
}

describe("Phase 8 supplier return plan", () => {
  it("loose pieces return first, value from exact batch cost", () => {
    const r = planSupplierReturn(batch(), 20, "due_reduction");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.looseReturned).toBe(7);
    expect(r.plan.sealedReturned).toBe(13);
    expect(r.plan.valuePaisa).toBe(2000);
    expect(r.plan.dueReductionPaisa).toBe(2000);
    expect(r.plan.cashRefundPaisa).toBe(0);
    expect(r.plan.remainingQuantityBaseUnits).toBe(80);
    expect(r.plan.remainingLooseBaseUnits).toBe(0);
    expect(r.plan.remainingCostPaisa).toBe(8000);
  });

  it("cash refund settlement does not reduce due", () => {
    const r = planSupplierReturn(batch(), 10, "cash_refund");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.cashRefundPaisa).toBe(1000);
    expect(r.plan.dueReductionPaisa).toBe(0);
  });

  it("returning everything returns exactly remaining cost, no paisa drift", () => {
    const r = planSupplierReturn(
      batch({ quantityBaseUnits: 3, looseQuantityBaseUnits: 3, totalCostRemainingPaisa: 100 }),
      3,
      "due_reduction",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.valuePaisa).toBe(100);
    expect(r.plan.remainingCostPaisa).toBe(0);
  });

  it("rejects zero, negative and over-stock returns", () => {
    expect(planSupplierReturn(batch(), 0, "due_reduction").ok).toBe(false);
    expect(planSupplierReturn(batch(), -5, "due_reduction").ok).toBe(false);
    expect(planSupplierReturn(batch(), 101, "due_reduction").ok).toBe(false);
  });

  it("value override is honoured, remaining cost still uses batch cost", () => {
    const r = planSupplierReturn(batch(), 20, "due_reduction", 1500);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.valuePaisa).toBe(1500);
    expect(r.plan.remainingCostPaisa).toBe(8000);
  });
});

describe("Phase 8 backup includes returns and memo photo", () => {
  it("round-trips supplierReturns and purchase memoPhotoDataUrl", () => {
    const backup = buildBackup(
      {
        purchases: [
          { id: "pur1", memoPhotoDataUrl: "data:image/jpeg;base64,abc" },
        ],
        supplierReturns: [{ id: "ret1", supplierId: "s1", valuePaisa: 2000 }],
      },
      "2026-12-18T00:00:00.000Z",
    );
    const parsed = parseBackup(serializeBackup(backup));
    expect(parsed.tables.supplierReturns).toHaveLength(1);
    expect(parsed.tables.purchases[0].memoPhotoDataUrl).toBe(
      "data:image/jpeg;base64,abc",
    );
  });
});
