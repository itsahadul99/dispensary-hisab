import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { DispensaryDb } from "../db/database";
import { completeSale, undoSale } from "../db/saleService";
import { recordCustomerReturn } from "../db/returnService";
import { importCatalogRows } from "../db/catalogService";
import { backupStatus, needsBackupNudge } from "../domain/backupHealth";
import { previewCatalogCsv, parseCsv } from "../domain/catalogImport";
import { checkClock, nextHeartbeat } from "../domain/clockGuard";
import {
  isValidPin,
  isWeakPin,
  lockoutSeconds,
  shouldAutoLock,
} from "../domain/pinLock";
import { defaultRefundPaisa, planCustomerReturn } from "../domain/saleReturn";
import { deviceCodeOf, formatReceiptNo } from "../features/sale/ReceiptPrint";
import { planSale } from "../domain/saleCart";
import type { Batch, Product } from "../domain/types";
import { mergeTables } from "../sync/eventLedger";
import { BACKUP_TABLES } from "../sync/exportImport";

const NOW = new Date("2026-12-19T10:00:00");

function product(patch: Partial<Product> = {}): Product {
  return {
    id: "p1", brandName: "Napa", genericName: "Paracetamol", strength: "500 mg",
    dosageForm: "Tablet", company: "Beximco", baseUnit: "piece", piecesPerStrip: 10,
    stripsPerBox: 10, defaultMrpPerStripPaisa: 1200, defaultMrpPerBaseUnitPaisa: 120,
    lowStockThresholdBaseUnits: 20, isAntibiotic: false, isPrescriptionOnly: false,
    isControlled: false, storageType: "normal", aliases: [], isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}
function batch(patch: Partial<Batch> = {}): Batch {
  return {
    id: "b1", productId: "p1", supplierId: null, batchNumber: "B1",
    expiryYearMonth: "2027-06", mrpPerStripPaisa: 1200, mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 100, totalCostRemainingPaisa: 12000,
    quantityBaseUnits: 120, looseQuantityBaseUnits: 0, status: "active",
    purchaseId: null, createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z", ...patch,
  };
}

describe("backup freshness", () => {
  it("no nudge until the shop has real data", () => {
    expect(backupStatus(null, NOW, false).level).toBe("none_needed");
  });
  it("never backed up is a nudge", () => {
    const s = backupStatus(null, NOW, true);
    expect(s.level).toBe("never");
    expect(needsBackupNudge(s)).toBe(true);
  });
  it("3 days is stale, 7 days is old, today is ok", () => {
    const day = 24 * 60 * 60 * 1000;
    const at = (d: number) => new Date(NOW.getTime() - d * day).toISOString();
    expect(backupStatus(at(0), NOW, true).level).toBe("ok");
    expect(backupStatus(at(3), NOW, true).level).toBe("stale");
    expect(backupStatus(at(7), NOW, true).level).toBe("old");
    expect(backupStatus("garbage", NOW, true).level).toBe("never");
  });
});

describe("clock guard", () => {
  it("flags a clock that moved backward, tolerates small drift", () => {
    expect(checkClock("2026-12-19T09:55:00", NOW).suspicious).toBe(false);
    expect(checkClock("2026-12-19T12:00:00", NOW).suspicious).toBe(true);
    expect(checkClock("2026-12-25T10:00:00", NOW).suspicious).toBe(true);
    expect(checkClock(null, NOW).suspicious).toBe(false);
  });
  it("heartbeat never moves backward", () => {
    const later = "2026-12-25T10:00:00.000Z";
    expect(nextHeartbeat(later, NOW)).toBe(later);
    expect(nextHeartbeat(null, NOW)).toBe(NOW.toISOString());
  });
});

describe("pin rules", () => {
  it("validates and rejects obvious pins", () => {
    expect(isValidPin("4821")).toBe(true);
    expect(isValidPin("12a4")).toBe(false);
    expect(isWeakPin("1111")).toBe(true);
    expect(isWeakPin("1234")).toBe(true);
    expect(isWeakPin("4821")).toBe(false);
  });
  it("lockout grows after repeated failures, capped", () => {
    expect(lockoutSeconds(2)).toBe(0);
    expect(lockoutSeconds(3)).toBe(15);
    expect(lockoutSeconds(4)).toBe(30);
    expect(lockoutSeconds(50)).toBe(300);
  });
  it("auto-lock only after the timeout", () => {
    expect(shouldAutoLock(0, 4 * 60_000, 5)).toBe(false);
    expect(shouldAutoLock(0, 5 * 60_000, 5)).toBe(true);
    expect(shouldAutoLock(null, 99, 5)).toBe(false);
    expect(shouldAutoLock(0, 99999999, 0)).toBe(false);
  });
});

describe("catalog csv import", () => {
  const header =
    "brand_name,generic_name,strength,dosage_form,company,base_unit,pieces_per_strip,strips_per_box,mrp_per_strip_taka,aliases,is_antibiotic,is_prescription_only";
  it("parses quotes, commas and CRLF", () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,2,3')).toEqual([
      ["a", "b,c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });
  it("valid, bad, and duplicate rows are separated with row numbers", () => {
    const text = [
      header,
      "Napa,Paracetamol,500 mg,Tablet,Beximco,piece,10,10,12,nepa|paracitamol,0,0",
      ",x,x,x,x,piece,10,10,12,,0,0",
      "Napa,Paracetamol,500 mg,Tablet,Beximco,piece,10,10,12,,0,0",
      "Seclo,Omeprazole,20 mg,Capsule,Square,piece,0,5,42,,1,1",
      "Zimax,Azithromycin,500 mg,Tablet,Square,piece,6,1,abc,,1,1",
      "Existing,G,5 mg,Tablet,Co,piece,10,10,10,,0,0",
    ].join("\n");
    const preview = previewCatalogCsv(text, [
      { brandName: "existing", strength: "5 MG", dosageForm: "tablet", company: "co" },
    ]);
    expect(preview.valid).toHaveLength(1);
    expect(preview.valid[0].aliases).toEqual(["nepa", "paracitamol"]);
    expect(preview.valid[0].mrpPerStripPaisa).toBe(1200);
    expect(preview.valid[0].mrpPerBaseUnitPaisa).toBe(120);
    expect(preview.errors.map((e) => e.rowNumber)).toEqual([3, 5, 6]);
    expect(preview.duplicates.map((e) => e.rowNumber)).toEqual([4, 7]);
  });
  it("rejects a file without the required header", () => {
    const p = previewCatalogCsv("foo,bar\n1,2", []);
    expect(p.valid).toHaveLength(0);
    expect(p.errors).toHaveLength(1);
  });
});

describe("customer return plan", () => {
  const item = { quantityBaseUnits: 10, lineTotalPaisa: 1200, costTotalPaisa: 1000, batchId: "b1" };
  const sale = { subtotalPaisa: 1200, discountPaisa: 0 };
  it("sealed good return restocks the same batch, loose unchanged", () => {
    const r = planCustomerReturn({
      item, sale, alreadyReturnedBaseUnits: 0, quantityBaseUnits: 10,
      form: "sealed", condition: "good", batch: batch({ quantityBaseUnits: 100, looseQuantityBaseUnits: 4 }),
      asOfDate: NOW,
    });
    expect(r.ok && r.plan.updatedBatch?.quantityBaseUnits).toBe(110);
    expect(r.ok && r.plan.updatedBatch?.looseQuantityBaseUnits).toBe(4);
    expect(r.ok && r.plan.refundPaisa).toBe(1200);
    expect(r.ok && r.plan.updatedBatch?.totalCostRemainingPaisa).toBe(13000);
  });
  it("loose good return grows loose quantity", () => {
    const r = planCustomerReturn({
      item, sale, alreadyReturnedBaseUnits: 0, quantityBaseUnits: 3,
      form: "loose", condition: "good", batch: batch({ quantityBaseUnits: 100, looseQuantityBaseUnits: 4 }),
      asOfDate: NOW,
    });
    expect(r.ok && r.plan.updatedBatch?.quantityBaseUnits).toBe(103);
    expect(r.ok && r.plan.updatedBatch?.looseQuantityBaseUnits).toBe(7);
  });
  it("damaged, expired and unknown-batch returns never reach sellable stock", () => {
    for (const [condition, b] of [
      ["damaged", batch()], ["expired", batch()], ["good", null],
      ["good", batch({ expiryYearMonth: "2026-10" })],
    ] as const) {
      const r = planCustomerReturn({
        item, sale, alreadyReturnedBaseUnits: 0, quantityBaseUnits: 2,
        form: "sealed", condition, batch: b, asOfDate: NOW,
      });
      expect(r.ok && r.plan.restock).toBe(false);
      expect(r.ok && r.plan.updatedBatch).toBeNull();
    }
  });
  it("cannot return more than sold, or refund more than paid", () => {
    expect(planCustomerReturn({
      item, sale, alreadyReturnedBaseUnits: 8, quantityBaseUnits: 3,
      form: "sealed", condition: "good", batch: batch(), asOfDate: NOW,
    }).ok).toBe(false);
    const high = planCustomerReturn({
      item, sale, alreadyReturnedBaseUnits: 0, quantityBaseUnits: 1,
      form: "sealed", condition: "good", batch: batch(), refundPaisa: 500, asOfDate: NOW,
    });
    expect(high.ok).toBe(false);
  });
  it("default refund is net of the sale discount", () => {
    expect(defaultRefundPaisa(item, { subtotalPaisa: 1200, discountPaisa: 120 }, 5)).toBe(540);
  });
});

describe("controlled medicine register", () => {
  it("is blocked without Rx/reason, and goes to the controlled register with it", () => {
    const p = product({ isControlled: true });
    const lines = [{ productId: "p1", quantity: 1, unit: "strip" as const }];
    const blocked = planSale([p], [batch()], lines, { customerGavePaisa: 1200, asOfDate: NOW });
    expect(blocked.ok).toBe(false);
    const ok = planSale([p], [batch()], lines, {
      customerGavePaisa: 1200, prescriptionReference: "Rx-9", controlledConfirmed: true, asOfDate: NOW,
    });
    expect(ok.ok && ok.plan.registerEntries.map((e) => e.kind)).toEqual(["controlled"]);
  });
  it("an antibiotic that is also controlled lands in both registers", () => {
    const p = product({ isControlled: true, isAntibiotic: true });
    const ok = planSale([p], [batch()], [{ productId: "p1", quantity: 1, unit: "strip" }], {
      customerGavePaisa: 1200, prescriptionReference: "Rx", controlledConfirmed: true, asOfDate: NOW,
    });
    expect(ok.ok && ok.plan.registerEntries.map((e) => e.kind).sort()).toEqual(["antibiotic", "controlled"]);
  });
});

let dbCounter = 0;
function freshDb() {
  return new DispensaryDb(`test-db-${++dbCounter}-${Math.random()}`);
}
async function seed(database: DispensaryDb) {
  await database.products.add(product());
  await database.batches.add(batch());
}

describe("customer return on the real database", () => {
  async function soldTenPieces() {
    const database = freshDb();
    await seed(database);
    const { items, sale } = await completeSale(
      { saleId: "sale-1", lines: [{ productId: "p1", quantity: 10, unit: "piece" }], customerGavePaisa: 1200, asOfDate: NOW },
      database,
    );
    return { database, item: items[0], sale };
  }

  it("restocks, refunds from the drawer, and is idempotent on double tap", async () => {
    const { database, item } = await soldTenPieces();
    expect((await database.batches.get("b1"))?.quantityBaseUnits).toBe(110);
    const input = { returnId: "ret-1", saleItemId: item.id, quantityBaseUnits: 4, form: "loose" as const, condition: "good" as const, asOfDate: NOW };
    const first = await recordCustomerReturn(input, database);
    const second = await recordCustomerReturn(input, database);
    expect(first.alreadyExisted).toBe(false);
    expect(second.alreadyExisted).toBe(true);
    expect(await database.saleReturns.count()).toBe(1);
    const b = await database.batches.get("b1");
    expect(b?.quantityBaseUnits).toBe(114);
    expect(b?.looseQuantityBaseUnits).toBe(4 + 0); // 10 loose opened -> sold 10 -> 0 loose, +4 returned
    const cash = await database.cashLedger.toArray();
    expect(cash.filter((c) => c.type === "customer_refund")).toHaveLength(1);
    expect(cash.find((c) => c.type === "customer_refund")?.amountPaisa).toBe(-480);
    expect(await database.stockMovements.where("referenceId").equals("ret-1").count()).toBe(1);
  });

  it("damaged return refunds but leaves shelf stock alone", async () => {
    const { database, item } = await soldTenPieces();
    await recordCustomerReturn(
      { returnId: "ret-d", saleItemId: item.id, quantityBaseUnits: 2, form: "sealed", condition: "damaged", asOfDate: NOW },
      database,
    );
    expect((await database.batches.get("b1"))?.quantityBaseUnits).toBe(110);
    const row = await database.saleReturns.get("ret-d");
    expect(row?.restocked).toBe(false);
    expect(row?.refundPaisa).toBe(240);
  });

  it("blocks over-returning across several returns, and blocks undo after a return", async () => {
    const { database, item, sale } = await soldTenPieces();
    await recordCustomerReturn(
      { returnId: "r1", saleItemId: item.id, quantityBaseUnits: 8, form: "loose", condition: "good", asOfDate: NOW },
      database,
    );
    await expect(
      recordCustomerReturn(
        { returnId: "r2", saleItemId: item.id, quantityBaseUnits: 3, form: "loose", condition: "good", asOfDate: NOW },
        database,
      ),
    ).rejects.toThrow();
    await expect(undoSale(sale.id, database)).rejects.toThrow();
    expect((await database.batches.get("b1"))?.quantityBaseUnits).toBe(118);
  });
});

describe("catalog import and migrations on the real database", () => {
  it("imports all rows in one go", async () => {
    const database = freshDb();
    const preview = previewCatalogCsv(
      "brand_name,pieces_per_strip,mrp_per_strip_taka\nA,10,10\nB,1,5",
      [],
    );
    expect(await importCatalogRows(preview.valid, database)).toBe(2);
    expect(await database.products.count()).toBe(2);
  });

  it("opening an old v1 database keeps every row (migration safety)", async () => {
    const name = `migrate-${Math.random()}`;
    const old = new Dexie(name);
    old.version(1).stores({
      products: "id, brandName, genericName, company, isActive, isDemo",
      batches: "id, productId, supplierId, expiryYearMonth, status, isDemo",
      stockMovements: "id, productId, batchId, movementType, referenceId, createdAt",
      sales: "id, businessDate, status, createdAt",
      saleItems: "id, saleId, productId, batchId",
      purchases: "id, supplierId, sourceType, status, businessDate, createdAt",
      purchaseItems: "id, purchaseId, productId, batchId",
      suppliers: "id, name, isDemo",
      cashLedger: "id, type, businessDate, referenceId, createdAt",
      meta: "key",
    });
    await old.table("products").add(product({ id: "old-p" }));
    await old.table("batches").add(batch({ id: "old-b", productId: "old-p" }));
    await old.table("sales").add({ id: "old-s", businessDate: "2026-12-01", status: "completed", createdAt: "2026-12-01T00:00:00.000Z" });
    old.close();

    const upgraded = new DispensaryDb(name);
    expect((await upgraded.products.get("old-p"))?.brandName).toBe("Napa");
    expect((await upgraded.batches.get("old-b"))?.quantityBaseUnits).toBe(120);
    expect(await upgraded.sales.count()).toBe(1);
    expect(await upgraded.saleReturns.count()).toBe(0);
  });
});

describe("merge covers every append-only table", () => {
  it("supplier and customer returns survive a device merge", () => {
    const row = { id: "x1", createdAt: "2026-12-19T00:00:00.000Z" };
    const result = mergeTables({}, { supplierReturns: [row], saleReturns: [{ ...row, id: "x2" }] });
    expect(result.tables.supplierReturns).toHaveLength(1);
    expect(result.tables.saleReturns).toHaveLength(1);
  });
  it("every backup table is either merged or deliberately skipped", () => {
    const skipped = new Set(["events", "meta"]);
    const merged = mergeTables({}, Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])));
    for (const t of BACKUP_TABLES) {
      if (!skipped.has(t)) expect(Object.keys(merged.tables)).toContain(t);
    }
  });
});

describe("receipt numbers", () => {
  const one = (id: string, extra = {}) => ({
    saleId: id,
    lines: [{ productId: "p1", quantity: 1, unit: "piece" as const }],
    customerGavePaisa: 1200,
    asOfDate: NOW,
    ...extra,
  });
  it("runs 1, 2, 3 within the day and an edited sale keeps its number", async () => {
    const database = freshDb();
    await seed(database);
    const a = await completeSale(one("s-a"), database);
    const b = await completeSale(one("s-b"), database);
    expect([a.sale.receiptNo, b.sale.receiptNo]).toEqual([1, 2]);
    const edited = await completeSale(one("s-b2", { replaceSaleId: "s-b" }), database);
    expect(edited.sale.receiptNo).toBe(2);
    const c = await completeSale(one("s-c"), database);
    expect(c.sale.receiptNo).toBe(3);
  });
});

describe("receipt number format", () => {
  it("shows date + running number, a device code only for multi-device shops", () => {
    expect(formatReceiptNo("2026-12-19", 7, "sale-abcdef")).toBe("261219-007");
    expect(formatReceiptNo("2026-12-19", 7, "sale-abcdef", "CD")).toBe("CD-261219-007");
    expect(formatReceiptNo("2026-12-19", undefined, "sale-abcdef")).toBe("abcdef");
    expect(deviceCodeOf("device-ab12cd")).toBe("CD");
  });
});
