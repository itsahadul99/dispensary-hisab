import Dexie from "dexie";
import {
  loadRegistry,
  resetRegistry,
  syncActiveShopNames,
  takePendingDeleteDbNames,
} from "../platform/shopRegistry";
import { db, type DispensaryDb } from "./database";

/** Every table in a shop database, for factory reset. */
export function shopTableNames(database: DispensaryDb = db): string[] {
  return database.tables.map((t) => t.name);
}

/**
 * Factory-reset ONE shop: wipe every table in its database. The shop
 * entry stays in the registry with a blank name, so the onboarding
 * wizard runs again on reload. Other shops are untouched.
 */
export async function resetCurrentShopData(
  database: DispensaryDb = db,
): Promise<void> {
  const tables = database.tables;
  await database.transaction("rw", tables, async () => {
    for (const table of tables) await table.clear();
    // No demo seed after a reset — the owner starts clean.
    await database.meta.put({
      key: "seededV1",
      value: "none",
      updatedAt: new Date().toISOString(),
    });
  });
  syncActiveShopNames("", "");
}

/**
 * Factory-reset EVERYTHING: wipe the open shop, delete every other
 * shop's database, and reset the registry to one fresh shop.
 * Caller clears the PIN and reloads.
 */
export async function resetAllShopsData(
  database: DispensaryDb = db,
): Promise<void> {
  const registry = loadRegistry();
  const currentDbName = database.name;
  for (const shop of registry.shops) {
    if (shop.dbName === currentDbName) continue;
    await Dexie.delete(shop.dbName).catch(() => {});
  }
  await resetCurrentShopData(database);
  resetRegistry();
}

/** Delete databases of shops removed earlier (runs once at startup). */
export async function deletePendingShopDatabases(): Promise<void> {
  for (const name of takePendingDeleteDbNames()) {
    await Dexie.delete(name).catch(() => {});
  }
}
