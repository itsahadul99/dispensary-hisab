import { describe, expect, it } from "vitest";
import {
  parseHashDetail,
  parseHashToScreen,
  screenToHash,
} from "../app/hashRoute";
import type {
  PurchaseItemRecord,
  PurchaseRecord,
  SaleItemRecord,
  SaleRecord,
  SupplierRecord,
} from "../db/database";
import {
  buildPurchaseDetails,
  buildSaleDetails,
  todayProfitPaisa,
} from "../domain/reportDetails";
import {
  planStockEdit,
  splitSealedLoose,
  type BatchEditInput,
  type ProductEditInput,
} from "../domain/stockEdit";
import type { Batch, Product } from "../domain/types";

const AS_OF = new Date("2026-12-15T10:00:00+06:00");

function product(overrides: Partial<Product> = {}): Product {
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
    defaultMrpPerStripPaisa: 1200,
    defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20,
    isAntibiotic: false,
    isPrescriptionOnly: false,
    isControlled: false,
    storageType: "normal",
    aliases: ["paracitamol"],
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    id: "b1",
    productId: "p1",
    supplierId: "s1",
    batchNumber: "B100",
    expiryYearMonth: "2027-06",
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 90,
    totalCostRemainingPaisa: 4500,
    quantityBaseUnits: 50,
    looseQuantityBaseUnits: 0,
    status: "active",
    purchaseId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function productInput(
  overrides: Partial<ProductEditInput> = {},
): ProductEditInput {
  return {
    brandName: "Napa",
    genericName: "Paracetamol",
    strength: "500 mg",
    dosageForm: "Tablet",
    company: "Beximco",
    piecesPerStrip: 10,
    stripsPerBox: 10,
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20,
    aliases: ["paracitamol"],
    isAntibiotic: false,
    isPrescriptionOnly: false,
    ...overrides,
  };
}

function batchInput(overrides: Partial<BatchEditInput> = {}): BatchEditInput {
  return {
    batchId: "b1",
    sealedStrips: 5,
    looseUnits: 0,
    baseQuantity: 50,
    expiryYearMonth: "2027-06",
    batchNumber: "B100",
    totalCostRemainingPaisa: 4500,
    costWasEdited: false,
    reason: "",
    ...overrides,
  };
}

describe("Stock edit: quantity correction stays honest", () => {
  it("plans a signed delta from sealed + loose and requires a reason", () => {
    const noReason = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ sealedStrips: 4, looseUnits: 3 }),
      AS_OF,
    );
    expect(noReason.ok).toBe(false);

    const result = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({
        sealedStrips: 4,
        looseUnits: 3,
        reason: "গুনে কম পেলাম",
      }),
      AS_OF,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.batch.quantityBaseUnits).toBe(43);
    expect(result.plan.batch.looseQuantityBaseUnits).toBe(3);
    expect(result.plan.quantityDelta).toBe(-7);
    expect(result.plan.looseDelta).toBe(3);
  });

  it("scales exact remaining cost with the corrected quantity", () => {
    const result = planStockEdit(
      product(),
      batch({ quantityBaseUnits: 50, totalCostRemainingPaisa: 4501 }),
      productInput(),
      batchInput({
        sealedStrips: 2,
        looseUnits: 5,
        reason: "গুনে কম পেলাম",
      }),
      AS_OF,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 25 of 50 pieces left: half of 4501 paisa, rounded once, no drift.
    expect(result.plan.batch.totalCostRemainingPaisa).toBe(2251);
  });

  it("owner-typed cost wins; zero quantity means zero cost + finished", () => {
    const typed = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ totalCostRemainingPaisa: 4000, costWasEdited: true }),
      AS_OF,
    );
    expect(typed.ok && typed.plan.batch.totalCostRemainingPaisa).toBe(4000);

    const zeroed = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ sealedStrips: 0, looseUnits: 0, reason: "নষ্ট/ভাঙা" }),
      AS_OF,
    );
    expect(zeroed.ok).toBe(true);
    if (!zeroed.ok) return;
    expect(zeroed.plan.batch.totalCostRemainingPaisa).toBe(0);
    expect(zeroed.plan.batch.status).toBe("finished");
    expect(zeroed.plan.needsConfirm).toBe(true);
  });

  it("price edit changes product + batch MRP going forward only", () => {
    const result = planStockEdit(
      product(),
      batch(),
      productInput({ mrpPerStripPaisa: 1500, mrpPerBaseUnitPaisa: 150 }),
      batchInput(),
      AS_OF,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.priceChanged).toBe(true);
    expect(result.plan.product.defaultMrpPerStripPaisa).toBe(1500);
    expect(result.plan.batch.mrpPerStripPaisa).toBe(1500);
    expect(result.plan.quantityDelta).toBe(0);
    expect(result.plan.needsConfirm).toBe(false);
  });

  it("expired or unknown expiry stays quarantined; corrected expiry reactivates", () => {
    const expired = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ expiryYearMonth: "2026-11" }),
      AS_OF,
    );
    expect(expired.ok && expired.plan.batch.status).toBe("quarantined");

    const unknown = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ expiryYearMonth: "" }),
      AS_OF,
    );
    expect(unknown.ok && unknown.plan.batch.status).toBe("quarantined");

    const fixed = planStockEdit(
      product(),
      batch({ status: "quarantined", expiryYearMonth: "" }),
      productInput(),
      batchInput({ expiryYearMonth: "2027-06" }),
      AS_OF,
    );
    expect(fixed.ok && fixed.plan.batch.status).toBe("active");
  });

  it("big changes need confirmation; small ones do not", () => {
    const big = planStockEdit(
      product(),
      batch(),
      productInput(),
      batchInput({ sealedStrips: 1, looseUnits: 0, reason: "গুনে কম পেলাম" }),
      AS_OF,
    );
    expect(big.ok && big.plan.needsConfirm).toBe(true);

    const priceJump = planStockEdit(
      product(),
      batch(),
      productInput({ mrpPerStripPaisa: 2400, mrpPerBaseUnitPaisa: 240 }),
      batchInput(),
      AS_OF,
    );
    expect(priceJump.ok && priceJump.plan.needsConfirm).toBe(true);

    const small = planStockEdit(
      product(),
      batch(),
      productInput({ lowStockThresholdBaseUnits: 30, aliases: ["nepa"] }),
      batchInput(),
      AS_OF,
    );
    expect(small.ok && small.plan.needsConfirm).toBe(false);
    expect(small.ok && small.plan.product.aliases).toEqual(["nepa"]);
  });

  it("splitSealedLoose round-trips sealed + loose for the form", () => {
    expect(
      splitSealedLoose(
        { quantityBaseUnits: 43, looseQuantityBaseUnits: 3 },
        10,
      ),
    ).toEqual({ sealedStrips: 4, looseUnits: 3 });
    expect(
      splitSealedLoose(
        { quantityBaseUnits: 43, looseQuantityBaseUnits: 0 },
        10,
      ),
    ).toEqual({ sealedStrips: 4, looseUnits: 3 });
    expect(
      splitSealedLoose({ quantityBaseUnits: 7, looseQuantityBaseUnits: 0 }, 1),
    ).toEqual({ sealedStrips: 0, looseUnits: 7 });
  });
});

describe("Report details behind the counts", () => {
  function sale(overrides: Partial<SaleRecord> = {}): SaleRecord {
    return {
      id: "sale1",
      businessDate: "2026-12-15",
      subtotalPaisa: 1200,
      discountPaisa: 0,
      roundingAdjustmentPaisa: 0,
      totalPaisa: 1200,
      cashReceivedPaisa: 2000,
      changePaisa: 800,
      bakiPaisa: 0,
      bakiName: null,
      prescriptionReference: null,
      status: "completed",
      stockMismatch: false,
      deviceId: "test",
      createdAt: "2026-12-15T10:00:00.000Z",
      updatedAt: "2026-12-15T10:00:00.000Z",
      ...overrides,
    };
  }
  function saleItem(
    overrides: Partial<SaleItemRecord> = {},
  ): SaleItemRecord {
    return {
      id: "si1",
      saleId: "sale1",
      productId: "p1",
      batchId: "b1",
      productNameSnapshot: "Napa 500 mg",
      quantityBaseUnits: 10,
      soldAs: "strip",
      unitPricePaisa: 1200,
      lineTotalPaisa: 1200,
      costTotalPaisa: 900,
      ...overrides,
    };
  }

  it("sale details carry items + profit, newest first, completed only", () => {
    const details = buildSaleDetails(
      [
        sale(),
        sale({
          id: "sale2",
          createdAt: "2026-12-15T11:00:00.000Z",
          totalPaisa: 500,
        }),
        sale({ id: "sale3", status: "cancelled" }),
      ],
      [
        saleItem(),
        saleItem({
          id: "si2",
          saleId: "sale2",
          lineTotalPaisa: 500,
          costTotalPaisa: null,
        }),
      ],
      "2026-12-15",
    );
    expect(details.map((d) => d.sale.id)).toEqual(["sale2", "sale1"]);
    expect(details[1].items).toHaveLength(1);
    expect(details[1].profitPaisa).toBe(300);
    expect(details[0].profitPaisa).toBeNull();
    expect(todayProfitPaisa(details)).toBe(300);
  });

  it("purchase details carry supplier + lines with bonus note", () => {
    const purchase: PurchaseRecord = {
      id: "pur1",
      sourceType: "sr_delivery",
      supplierId: "s1",
      invoiceNumber: "M-1",
      memoPhotoDataUrl: null,
      totalBillPaisa: 9000,
      cashPaidPaisa: 5000,
      duePaisa: 4000,
      transportExpensePaisa: 0,
      status: "completed",
      businessDate: "2026-12-15",
      deviceId: "test",
      createdAt: "2026-12-15T09:00:00.000Z",
      updatedAt: "2026-12-15T09:00:00.000Z",
    };
    const item: PurchaseItemRecord = {
      id: "pi1",
      purchaseId: "pur1",
      productId: "p1",
      batchId: "b1",
      quantityBaseUnits: 100,
      freeQuantityBaseUnits: 10,
      lineTotalCostPaisa: 9000,
      expiryYearMonth: "2027-06",
      batchNumber: "B100",
    };
    const supplier: SupplierRecord = {
      id: "s1",
      name: "Beximco SR",
      phone: "01700000000",
      company: "Beximco",
      openingDuePaisa: 0,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const details = buildPurchaseDetails(
      [purchase],
      [item],
      [product()],
      [supplier],
    );
    expect(details).toHaveLength(1);
    expect(details[0].supplierName).toBe("Beximco SR");
    expect(details[0].lines[0].productName).toContain("Napa");
    expect(details[0].lines[0].quantityLabel).toContain("বোনাস 10");
  });
});

describe("Hash detail deep links", () => {
  it("round-trips screen + detail and ignores detail for screen parsing", () => {
    expect(screenToHash("stock", "near_expiry")).toBe(
      "#/stock?detail=near_expiry",
    );
    expect(parseHashToScreen("#/stock?detail=near_expiry")).toBe("stock");
    expect(parseHashDetail("#/stock?detail=near_expiry")).toBe("near_expiry");
    expect(parseHashDetail("#/reports?detail=sales")).toBe("sales");
    expect(parseHashDetail("#/sale")).toBeNull();
    expect(screenToHash("sale")).toBe("#/sale");
  });
});
