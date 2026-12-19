import type { BaseUnit, Product } from "../domain/types";
import { isFreshShop } from "../platform/shopRegistry";
import { db, type DispensaryDb } from "./database";
import { recordEvent } from "./eventService";

const NOW = "2026-12-15T00:00:00.000Z";
// Demo prices are examples only, not real MRP. UI marks these as demo.
type SeedRow = [
  string,
  string,
  string,
  string,
  string,
  BaseUnit,
  number,
  number,
  number,
  string[],
  boolean?,
  boolean?,
];
const ROWS: SeedRow[] = [
  [
    "Napa",
    "Paracetamol",
    "500 mg",
    "Tablet",
    "Beximco",
    "piece",
    10,
    10,
    1200,
    ["nepa", "paracitamol"],
  ],
  [
    "Napa Extra",
    "Paracetamol + Caffeine",
    "500 mg",
    "Tablet",
    "Beximco",
    "piece",
    10,
    10,
    3000,
    ["napa extra"],
  ],
  [
    "Napa",
    "Paracetamol",
    "120 mg/5 ml",
    "Syrup",
    "Beximco",
    "bottle",
    1,
    12,
    3500,
    ["napa syrup"],
  ],
  [
    "Ace",
    "Paracetamol",
    "500 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    1200,
    ["ace"],
  ],
  [
    "Seclo",
    "Omeprazole",
    "20 mg",
    "Capsule",
    "Square",
    "piece",
    10,
    10,
    6000,
    ["siklo", "gas"],
  ],
  [
    "Seclo",
    "Omeprazole",
    "40 mg",
    "Capsule",
    "Square",
    "piece",
    10,
    10,
    11000,
    ["siklo 40"],
  ],
  [
    "Sergel",
    "Esomeprazole",
    "20 mg",
    "Capsule",
    "Healthcare",
    "piece",
    10,
    10,
    7000,
    ["sarjel", "sergel"],
  ],
  [
    "Alatrol",
    "Cetirizine",
    "10 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    3000,
    ["alatrol", "allergy"],
  ],
  [
    "Fexo",
    "Fexofenadine",
    "120 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    8000,
    ["fexo"],
  ],
  [
    "Monas",
    "Montelukast",
    "10 mg",
    "Tablet",
    "Acme",
    "piece",
    10,
    10,
    15000,
    ["monas"],
  ],
  [
    "Azithrocin",
    "Azithromycin",
    "500 mg",
    "Tablet",
    "Beximco",
    "piece",
    3,
    10,
    9000,
    ["azithromycin"],
    true,
    true,
  ],
  [
    "Ciprocin",
    "Ciprofloxacin",
    "500 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    12000,
    ["cipro"],
    true,
    true,
  ],
  [
    "Moxacil",
    "Amoxicillin",
    "500 mg",
    "Capsule",
    "Square",
    "piece",
    10,
    10,
    8000,
    ["moxacil"],
    true,
    true,
  ],
  [
    "Cef-3",
    "Cefixime",
    "200 mg",
    "Capsule",
    "Square",
    "piece",
    10,
    10,
    35000,
    ["cef3"],
    true,
    true,
  ],
  [
    "Flagyl",
    "Metronidazole",
    "400 mg",
    "Tablet",
    "Sanofi",
    "piece",
    10,
    10,
    3000,
    ["flagyl"],
    true,
    true,
  ],
  [
    "Histacin",
    "Chlorpheniramine",
    "4 mg",
    "Tablet",
    "Opsonin",
    "piece",
    10,
    10,
    1000,
    ["histacin"],
  ],
  [
    "Emistat",
    "Ondansetron",
    "8 mg",
    "Tablet",
    "Incepta",
    "piece",
    10,
    10,
    12000,
    ["emistat", "bomi"],
  ],
  [
    "Antacid",
    "Aluminium Hydroxide",
    "200 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    2000,
    ["antacid", "gas"],
  ],
  [
    "ORS",
    "Oral Rehydration Salt",
    "",
    "Sachet",
    "SMC",
    "sachet",
    1,
    100,
    1000,
    ["ors", "saline"],
  ],
  [
    "Zinc",
    "Zinc Sulfate",
    "20 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    3000,
    ["zinc"],
  ],
  [
    "Calbo",
    "Calcium",
    "500 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    8000,
    ["calcium"],
  ],
  [
    "Amlodac",
    "Amlodipine",
    "5 mg",
    "Tablet",
    "Beximco",
    "piece",
    10,
    10,
    6000,
    ["amlodipine", "pressure"],
    false,
    true,
  ],
  [
    "Losartan",
    "Losartan",
    "50 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    8000,
    ["losartan", "pressure"],
    false,
    true,
  ],
  [
    "Metformin",
    "Metformin",
    "500 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    3000,
    ["metformin", "diabetes"],
    false,
    true,
  ],
  [
    "Insulin",
    "Insulin",
    "",
    "Injection",
    "Novo Nordisk",
    "vial",
    1,
    1,
    45000,
    ["insulin"],
    false,
    true,
  ],
  [
    "Diclofenac",
    "Diclofenac",
    "50 mg",
    "Tablet",
    "Square",
    "piece",
    10,
    10,
    4000,
    ["diclofenac", "betha"],
  ],
  [
    "Ketorolac",
    "Ketorolac",
    "10 mg",
    "Tablet",
    "Renata",
    "piece",
    10,
    10,
    8000,
    ["ketorolac", "betha"],
  ],
  [
    "Betnovate",
    "Betamethasone",
    "",
    "Cream",
    "GSK",
    "tube",
    1,
    1,
    9000,
    ["betnovate", "cream"],
  ],
  [
    "Napa",
    "Paracetamol",
    "80 mg/ml",
    "Drops",
    "Beximco",
    "bottle",
    1,
    12,
    2000,
    ["napa drops"],
  ],
  [
    "Salbutamol",
    "Salbutamol",
    "100 mcg",
    "Inhaler",
    "Beximco",
    "inhaler",
    1,
    1,
    25000,
    ["inhaler", "sash"],
  ],
  [
    "Syringe",
    "Disposable Syringe",
    "5 ml",
    "Surgical",
    "JMI",
    "piece",
    1,
    100,
    1000,
    ["syringe"],
  ],
  [
    "Gauze",
    "Sterile Gauze",
    "",
    "Surgical",
    "JMI",
    "packet",
    1,
    50,
    2000,
    ["gauze", "bandage"],
  ],
];

export function demoProducts(): Product[] {
  return ROWS.map((r, i) => ({
    id: `demo-product-${i + 1}`,
    brandName: r[0],
    genericName: r[1],
    strength: r[2],
    dosageForm: r[3],
    company: r[4],
    baseUnit: r[5],
    piecesPerStrip: r[6],
    stripsPerBox: r[7],
    defaultMrpPerStripPaisa: r[6] > 1 ? r[8] : null,
    defaultMrpPerBaseUnitPaisa: r[6] > 1 ? Math.round(r[8] / r[6]) : r[8],
    lowStockThresholdBaseUnits: r[6] > 1 ? 20 : 5,
    isAntibiotic: Boolean(r[10]),
    isPrescriptionOnly: Boolean(r[11]),
    isControlled: false,
    storageType: r[0] === "Insulin" ? "fridge" : "normal",
    aliases: r[9],
    barcode: null,
    isActive: true,
    isDemo: true,
    createdAt: NOW,
    updatedAt: NOW,
  }));
}

export async function ensureSeedData(
  database: DispensaryDb = db,
): Promise<void> {
  const seeded = await database.meta.get("seededV1");
  if (seeded) return;
  // A shop created from "নতুন দোকান" starts truly empty — no demo data,
  // the onboarding wizard runs instead. (Only for the live app database;
  // tests pass their own database and keep the old behaviour.)
  if (database === db && isFreshShop()) {
    await database.meta.put({
      key: "seededV1",
      value: "none",
      updatedAt: new Date().toISOString(),
    });
    return;
  }
  const count = await database.products.count();
  if (count > 0) {
    await database.meta.put({
      key: "seededV1",
      value: "existing-data",
      updatedAt: new Date().toISOString(),
    });
    return;
  }
  const products = demoProducts();
  await database.transaction(
    "rw",
    database.products,
    database.batches,
    database.stockMovements,
    database.suppliers,
    database.meta,
    async () => {
      await database.products.bulkAdd(products);
      await database.suppliers.add({
        id: "demo-supplier-1",
        name: "Demo Supplier (SR)",
        phone: null,
        company: "Demo",
        openingDuePaisa: 0,
        isDemo: true,
        createdAt: NOW,
        updatedAt: NOW,
      });
      // Demo opening stock for first 8 products so stock screen is testable.
      for (const [index, product] of products.slice(0, 8).entries()) {
        const qty = product.piecesPerStrip > 1 ? 117 - index * 7 : 8;
        const loose = product.piecesPerStrip > 1 ? 7 : 0;
        const batchId = `demo-batch-${index + 1}`;
        const cost = Math.round(
          qty * product.defaultMrpPerBaseUnitPaisa * 0.88,
        );
        await database.batches.add({
          id: batchId,
          productId: product.id,
          supplierId: "demo-supplier-1",
          batchNumber: `DEMO-${index + 1}`,
          expiryYearMonth: index === 0 ? "2027-01" : "2027-06",
          mrpPerStripPaisa: product.defaultMrpPerStripPaisa,
          mrpPerBaseUnitPaisa: product.defaultMrpPerBaseUnitPaisa,
          costPerBaseUnitPaisa: Math.round(cost / qty),
          totalCostRemainingPaisa: cost,
          originalQuantityBaseUnits: qty,
          quantityBaseUnits: qty,
          looseQuantityBaseUnits: loose,
          status: "active",
          purchaseId: null,
          isDemo: true,
          createdAt: NOW,
          updatedAt: NOW,
        });
        await database.stockMovements.add({
          id: `demo-movement-${index + 1}`,
          productId: product.id,
          batchId,
          movementType: "opening_stock",
          quantityChangeBaseUnits: qty,
          looseQuantityChange: loose,
          referenceType: "demo_seed",
          referenceId: null,
          reason: "Demo opening stock",
          deviceId: "demo",
          createdAt: NOW,
          isDemo: true,
        });
      }
      await database.meta.put({
        key: "seededV1",
        value: "demo",
        updatedAt: new Date().toISOString(),
      });
    },
  );
}

export async function deleteDemoData(
  database: DispensaryDb = db,
): Promise<void> {
  await database.transaction(
    "rw",
    [
      database.products,
      database.batches,
      database.stockMovements,
      database.suppliers,
      database.meta,
      database.events,
    ],
    async () => {
      const demoProducts = await database.products
        .where("isDemo")
        .equals(1)
        .toArray()
        .catch(() => []);
      // Dexie boolean indexing varies; fall back to full scan for correctness.
      const allProducts = demoProducts.length
        ? demoProducts
        : (await database.products.toArray()).filter((p) => p.isDemo);
      const ids = new Set(allProducts.map((p) => p.id));
      const batches = (await database.batches.toArray()).filter(
        (b) => b.isDemo || ids.has(b.productId),
      );
      const movements = (await database.stockMovements.toArray()).filter(
        (m) => m.isDemo || ids.has(m.productId),
      );
      const suppliers = (await database.suppliers.toArray()).filter(
        (s) => s.isDemo,
      );
      await database.stockMovements.bulkDelete(movements.map((m) => m.id));
      await database.batches.bulkDelete(batches.map((b) => b.id));
      await database.products.bulkDelete([...ids]);
      await database.suppliers.bulkDelete(suppliers.map((s) => s.id));
      await database.meta.put({
        key: "seededV1",
        value: "demo-deleted",
        updatedAt: new Date().toISOString(),
      });
      // Drop ledger events that only describe demo rows.
      const demoIds = new Set<string>([
        ...ids,
        ...batches.map((b) => b.id),
        ...movements.map((m) => m.id),
        ...suppliers.map((x) => x.id),
      ]);
      const demoEvents = (await database.events.toArray()).filter(
        (e) => e.entityId !== null && demoIds.has(e.entityId),
      );
      await database.events.bulkDelete(demoEvents.map((e) => e.id));
    },
  );
  await recordEvent(database, {
    type: "demo_data_deleted",
    entityType: "demo",
  });
}
