import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { DispensaryDb } from "../db/database";
import { resetCurrentShopData } from "../db/shopService";
import {
  activeDbName,
  activeShop,
  addShop,
  loadRegistry,
  parseRegistry,
  removeShop,
  renameShop,
  resetRegistry,
  switchShop,
  takePendingDeleteDbNames,
  type KeyValueStorage,
} from "../platform/shopRegistry";

function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe("shop registry", () => {
  it("first shop keeps the original database name (existing data preserved)", () => {
    const storage = memoryStorage();
    const registry = loadRegistry(storage);
    expect(registry.shops).toHaveLength(1);
    expect(activeShop(registry).dbName).toBe("dispensary-hisab");
    expect(activeDbName(storage)).toBe("dispensary-hisab");
  });

  it("corrupt registry falls back to the original shop", () => {
    expect(activeShop(parseRegistry("{not json")).dbName).toBe(
      "dispensary-hisab",
    );
    expect(activeShop(parseRegistry('{"shops":[]}')).dbName).toBe(
      "dispensary-hisab",
    );
  });

  it("addShop creates an isolated fresh shop and makes it active", () => {
    const storage = memoryStorage();
    const shop = addShop({ name: "করিম ফার্মেসি", ownerName: "করিম" }, storage);
    expect(shop.dbName).not.toBe("dispensary-hisab");
    expect(shop.dbName.startsWith("dispensary-hisab-")).toBe(true);
    expect(shop.fresh).toBe(true);
    expect(activeDbName(storage)).toBe(shop.dbName);
    const registry = loadRegistry(storage);
    expect(registry.shops).toHaveLength(2);
    expect(registry.shops[0].dbName).toBe("dispensary-hisab");
  });

  it("switch and rename work; unknown shop cannot be switched to", () => {
    const storage = memoryStorage();
    const shop = addShop({ name: "দ্বিতীয়" }, storage);
    expect(switchShop("shop-1", storage)).toBe(true);
    expect(activeDbName(storage)).toBe("dispensary-hisab");
    expect(switchShop("nope", storage)).toBe(false);
    expect(renameShop(shop.id, "নতুন নাম", storage)).toBe(true);
    expect(loadRegistry(storage).shops[1].name).toBe("নতুন নাম");
    expect(renameShop(shop.id, "  ", storage)).toBe(false);
  });

  it("last shop cannot be deleted; deleting active queues its DB", () => {
    const storage = memoryStorage();
    expect(removeShop("shop-1", storage)).toBeNull();
    const shop = addShop({ name: "দ্বিতীয়" }, storage);
    const result = removeShop(shop.id, storage);
    expect(result?.wasActive).toBe(true);
    expect(activeDbName(storage)).toBe("dispensary-hisab");
    expect(takePendingDeleteDbNames(storage)).toEqual([shop.dbName]);
    // Queue is cleared after taking.
    expect(takePendingDeleteDbNames(storage)).toEqual([]);
  });

  it("resetRegistry returns one fresh shop and queues old DBs", () => {
    const storage = memoryStorage();
    const shop = addShop({ name: "দ্বিতীয়" }, storage);
    const registry = resetRegistry(storage);
    expect(registry.shops).toHaveLength(1);
    expect(registry.shops[0].fresh).toBe(true);
    expect(registry.pendingDeleteDbNames).toContain(shop.dbName);
  });
});

describe("shop data isolation (separate databases)", () => {
  it("a sale/stock in shop A does not touch shop B", async () => {
    const a = new DispensaryDb("test-shop-a");
    const b = new DispensaryDb("test-shop-b");
    await a.open();
    await b.open();
    await a.meta.put({
      key: "shopName",
      value: "Shop A",
      updatedAt: new Date().toISOString(),
    });
    await a.sales.add({
      id: "sale-a1",
      businessDate: "2026-12-19",
      subtotalPaisa: 1000,
      discountPaisa: 0,
      roundingAdjustmentPaisa: 0,
      totalPaisa: 1000,
      cashReceivedPaisa: 1000,
      changePaisa: 0,
      bakiPaisa: 0,
      bakiName: null,
      prescriptionReference: null,
      status: "completed",
      stockMismatch: false,
      deviceId: "test",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    expect(await a.sales.count()).toBe(1);
    expect(await b.sales.count()).toBe(0);
    expect(await b.meta.get("shopName")).toBeUndefined();
    a.close();
    b.close();
    await DispensaryDb.delete("test-shop-a");
    await DispensaryDb.delete("test-shop-b");
  });

  it("resetCurrentShopData wipes only that shop and blocks demo reseed", async () => {
    const a = new DispensaryDb("test-reset-a");
    const b = new DispensaryDb("test-reset-b");
    await a.open();
    await b.open();
    for (const database of [a, b]) {
      await database.meta.put({
        key: "shopName",
        value: "X",
        updatedAt: new Date().toISOString(),
      });
      await database.suppliers.add({
        id: "s1",
        name: "Supplier",
        phone: null,
        company: null,
        openingDuePaisa: 500,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    await resetCurrentShopData(a);
    expect(await a.suppliers.count()).toBe(0);
    expect(await a.meta.get("shopName")).toBeUndefined();
    expect((await a.meta.get("seededV1"))?.value).toBe("none");
    // Other shop untouched.
    expect(await b.suppliers.count()).toBe(1);
    expect((await b.meta.get("shopName"))?.value).toBe("X");
    a.close();
    b.close();
    await DispensaryDb.delete("test-reset-a");
    await DispensaryDb.delete("test-reset-b");
  });
});

describe("manual lock persistence", () => {
  it("manual lock flag survives reload (localStorage) until cleared", async () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      value: fake,
      configurable: true,
    });
    try {
      const { clearManualLock, isManuallyLocked, setManualLock } =
        await import("../platform/pinStore");
      expect(isManuallyLocked()).toBe(false);
      setManualLock();
      expect(isManuallyLocked()).toBe(true);
      clearManualLock();
      expect(isManuallyLocked()).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", {
        value: original,
        configurable: true,
      });
    }
  });
});
