import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { DispensaryDb } from "../db/database";
import {
  listReturnableBatches,
  recordSupplierReturn,
} from "../db/purchaseService";
import { productExpiredBadge } from "../domain/expiry";
import { saleConfirmationReasons } from "../domain/saleCart";
import type { Batch, Product } from "../domain/types";
import {
  checklistProgress,
  deriveFirstRunChecklist,
  FIRST_RUN_CHECKLIST,
} from "../sync/eventLedger";

const NOW = new Date("2026-12-19T10:00:00.000Z");

function product(patch: Partial<Product> = {}): Product {
  return {
    id: "p1",
    brandName: "Napa",
    genericName: "Paracetamol",
    strength: "500 mg",
    dosageForm: "Tablet",
    company: "Beximco",
    baseUnit: "piece",
    piecesPerStrip: 10,
    stripsPerBox: 10,
    defaultMrpPerStripPaisa: 2000,
    defaultMrpPerBaseUnitPaisa: 200,
    aliases: [],
    lowStockThresholdBaseUnits: 20,
    isAntibiotic: false,
    isPrescriptionOnly: false,
    isControlled: false,
    storageType: "normal",
    isActive: true,
    isDemo: false,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}

function batch(patch: Partial<Batch> = {}): Batch {
  return {
    id: "b1",
    productId: "p1",
    supplierId: "s1",
    batchNumber: null,
    expiryYearMonth: "2028-06",
    mrpPerStripPaisa: 2000,
    mrpPerBaseUnitPaisa: 200,
    costPerBaseUnitPaisa: 150,
    totalCostRemainingPaisa: 15000,
    quantityBaseUnits: 100,
    looseQuantityBaseUnits: 0,
    status: "active",
    purchaseId: "pur1",
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}

describe("QA bug 1: supplier return linkage", () => {
  it("lists only batches bought from that supplier, never opening stock", async () => {
    const database = new DispensaryDb(`qa-return-${Math.random()}`);
    await database.products.bulkAdd([
      product(),
      product({ id: "p2", brandName: "Histacin" }),
    ]);
    await database.batches.bulkAdd([
      batch(),
      // Expired opening stock, never bought from any supplier.
      batch({
        id: "b-open",
        productId: "p2",
        supplierId: null,
        purchaseId: null,
        expiryYearMonth: "2026-10",
        quantityBaseUnits: 10,
      }),
      batch({ id: "b-other", supplierId: "s2" }),
    ]);
    const rows = await listReturnableBatches("s1", database);
    expect(rows.map((r) => r.batch.id)).toEqual(["b1"]);
  });

  it("rejects returning unassigned or other-supplier batches", async () => {
    const database = new DispensaryDb(`qa-return2-${Math.random()}`);
    await database.products.add(product());
    await database.suppliers.add({
      id: "s1",
      name: "Supplier One",
      phone: null,
      company: null,
      openingDuePaisa: 0,
      isDemo: false,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    await database.batches.bulkAdd([
      batch({ id: "b-open", supplierId: null, purchaseId: null }),
      batch({ id: "b-other", supplierId: "s2" }),
    ]);
    for (const batchId of ["b-open", "b-other"]) {
      await expect(
        recordSupplierReturn(
          {
            returnId: `ret-${batchId}`,
            supplierId: "s1",
            batchId,
            quantityBaseUnits: 10,
            settlement: "due_reduction",
            reason: "expiry",
            asOfDate: NOW,
          },
          database,
        ),
      ).rejects.toThrow();
    }
    expect(await database.supplierReturns.count()).toBe(0);
  });
});

describe("QA bug 2: sale confirmation gating", () => {
  it("requires confirmation for over-stock and high discount only", () => {
    expect(
      saleConfirmationReasons({
        stockMismatch: false,
        highDiscountWarning: false,
      }),
    ).toEqual([]);
    expect(
      saleConfirmationReasons({
        stockMismatch: true,
        highDiscountWarning: false,
      }),
    ).toEqual(["over_stock"]);
    expect(
      saleConfirmationReasons({
        stockMismatch: false,
        highDiscountWarning: true,
      }),
    ).toEqual(["high_discount"]);
    expect(
      saleConfirmationReasons({
        stockMismatch: true,
        highDiscountWarning: true,
      }),
    ).toEqual(["over_stock", "high_discount"]);
  });
});

describe("QA bug 3: expired badge in sale search", () => {
  it("distinguishes expired-only from partly expired stock", () => {
    expect(
      productExpiredBadge(
        [{ expiryYearMonth: "2026-10", quantityBaseUnits: 10, status: "active" }],
        NOW,
      ),
    ).toBe("expired_only");
    expect(
      productExpiredBadge(
        [
          { expiryYearMonth: "2026-10", quantityBaseUnits: 10, status: "active" },
          { expiryYearMonth: "2028-06", quantityBaseUnits: 50, status: "active" },
        ],
        NOW,
      ),
    ).toBe("has_expired");
    expect(
      productExpiredBadge(
        [{ expiryYearMonth: "2028-06", quantityBaseUnits: 50, status: "active" }],
        NOW,
      ),
    ).toBeNull();
    expect(productExpiredBadge([], NOW)).toBeNull();
  });
});

describe("QA bug 4: setup checklist auto-ticks from real state", () => {
  it("ticks every step the shopkeeper already did", () => {
    const state = deriveFirstRunChecklist({
      shopName: "Muse Test Pharmacy",
      hasDemoData: false,
      hasRealStock: true,
      hasSupplierDue: true,
      hasOpeningCash: true,
      lastExportAt: NOW.toISOString(),
    });
    expect(checklistProgress(FIRST_RUN_CHECKLIST, state)).toEqual({
      done: 6,
      total: 6,
    });
  });

  it("keeps manual ticks and leaves undone steps open", () => {
    const state = deriveFirstRunChecklist(
      {
        shopName: "",
        hasDemoData: true,
        hasRealStock: false,
        hasSupplierDue: false,
        hasOpeningCash: false,
        lastExportAt: null,
      },
      { "supplier-due": true },
    );
    expect(state["supplier-due"]).toBe(true);
    expect(state["shop-name"]).toBeUndefined();
    expect(state["demo-delete"]).toBeUndefined();
    expect(checklistProgress(FIRST_RUN_CHECKLIST, state).done).toBe(1);
  });
});
