import type { CatalogRow } from "../domain/catalogImport";
import type { Product } from "../domain/types";
import { db, getDeviceId, newId, type DispensaryDb } from "./database";
import { recordEvent } from "./eventService";

/** Save a previewed catalog in one transaction (all rows or none). */
export async function importCatalogRows(
  rows: readonly CatalogRow[],
  database: DispensaryDb = db,
): Promise<number> {
  if (rows.length === 0) return 0;
  const now = new Date().toISOString();
  const products: Product[] = rows.map((r) => ({
    id: newId("product"),
    brandName: r.brandName,
    genericName: r.genericName,
    strength: r.strength,
    dosageForm: r.dosageForm,
    company: r.company,
    baseUnit: r.baseUnit,
    piecesPerStrip: r.piecesPerStrip,
    stripsPerBox: r.stripsPerBox,
    defaultMrpPerStripPaisa: r.mrpPerStripPaisa,
    defaultMrpPerBaseUnitPaisa: r.mrpPerBaseUnitPaisa,
    lowStockThresholdBaseUnits: r.piecesPerStrip > 1 ? 20 : 5,
    isAntibiotic: r.isAntibiotic,
    isPrescriptionOnly: r.isPrescriptionOnly,
    isControlled: r.isControlled,
    storageType: "normal",
    aliases: r.aliases,
    barcode: null,
    isActive: true,
    isDemo: false,
    createdAt: now,
    updatedAt: now,
  }));
  const deviceId = await getDeviceId(database);
  await database.transaction("rw", database.products, async () => {
    await database.products.bulkAdd(products);
  });
  await recordEvent(database, {
    deviceId,
    type: "catalog_imported",
    entityType: "product",
    payload: { count: products.length },
  });
  return products.length;
}
