/**
 * Multi-shop registry.
 *
 * Each shop gets its OWN IndexedDB database, so medicines, stock, sales,
 * purchases, suppliers, cash and settings are isolated by construction —
 * no shopId filtering anywhere in the app. The first shop keeps the
 * original database name ("dispensary-hisab"), so existing installs keep
 * every row untouched; new shops get "dispensary-hisab-<id>".
 *
 * The registry itself (shop list + which shop is open) lives in
 * localStorage because database.ts must know the active database name
 * synchronously at module load. Switching shops = set active + reload.
 */

export interface ShopEntry {
  id: string;
  /** Display name; mirrors meta.shopName inside that shop's database. */
  name: string;
  ownerName: string;
  dbName: string;
  createdAt: string;
  /** True for shops created here (no demo seed; onboarding wizard runs). */
  fresh?: boolean;
  /** Per-shop UI language; absent = follow the global preference. */
  lang?: "bn" | "en";
}

export interface ShopRegistry {
  shops: ShopEntry[];
  activeShopId: string;
  /** Database names queued for deletion after a reload (deleted active shop). */
  pendingDeleteDbNames: string[];
}

export const REGISTRY_KEY = "hisab.shops.v1";
export const FIRST_SHOP_DB = "dispensary-hisab";

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function firstShop(now: string): ShopEntry {
  return {
    id: "shop-1",
    name: "",
    ownerName: "",
    dbName: FIRST_SHOP_DB,
    createdAt: now,
  };
}

export function emptyRegistry(now = new Date().toISOString()): ShopRegistry {
  const shop = firstShop(now);
  return { shops: [shop], activeShopId: shop.id, pendingDeleteDbNames: [] };
}

export function parseRegistry(raw: string | null): ShopRegistry {
  if (!raw) return emptyRegistry();
  try {
    const parsed = JSON.parse(raw) as Partial<ShopRegistry>;
    const shops = (parsed.shops ?? []).filter(
      (s): s is ShopEntry =>
        Boolean(s) &&
        typeof s.id === "string" &&
        typeof s.dbName === "string" &&
        s.dbName.length > 0,
    );
    if (shops.length === 0) return emptyRegistry();
    const activeShopId = shops.some((s) => s.id === parsed.activeShopId)
      ? (parsed.activeShopId as string)
      : shops[0].id;
    return {
      shops: shops.map((s) => ({
        id: s.id,
        name: typeof s.name === "string" ? s.name : "",
        ownerName: typeof s.ownerName === "string" ? s.ownerName : "",
        dbName: s.dbName,
        createdAt: typeof s.createdAt === "string" ? s.createdAt : "",
        fresh: s.fresh === true,
        lang: s.lang === "en" || s.lang === "bn" ? s.lang : undefined,
      })),
      activeShopId,
      pendingDeleteDbNames: Array.isArray(parsed.pendingDeleteDbNames)
        ? parsed.pendingDeleteDbNames.filter(
            (n): n is string => typeof n === "string",
          )
        : [],
    };
  } catch {
    return emptyRegistry();
  }
}

export function loadRegistry(
  storage: KeyValueStorage | null = defaultStorage(),
): ShopRegistry {
  return parseRegistry(storage?.getItem(REGISTRY_KEY) ?? null);
}

export function saveRegistry(
  registry: ShopRegistry,
  storage: KeyValueStorage | null = defaultStorage(),
): void {
  storage?.setItem(REGISTRY_KEY, JSON.stringify(registry));
}

export function activeShop(registry: ShopRegistry): ShopEntry {
  return (
    registry.shops.find((s) => s.id === registry.activeShopId) ??
    registry.shops[0]
  );
}

/** Database name for the currently open shop (read at module load). */
export function activeDbName(
  storage: KeyValueStorage | null = defaultStorage(),
): string {
  return activeShop(loadRegistry(storage)).dbName;
}

export function isFreshShop(
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  return activeShop(loadRegistry(storage)).fresh === true;
}

function newShopId(): string {
  const c = globalThis.crypto;
  if (c && "randomUUID" in c) return `shop-${c.randomUUID().slice(0, 8)}`;
  return `shop-${Date.now().toString(36)}`;
}

/** Add a shop and make it active. Caller reloads the app afterwards. */
export function addShop(
  input: { name: string; ownerName?: string },
  storage: KeyValueStorage | null = defaultStorage(),
): ShopEntry {
  const registry = loadRegistry(storage);
  const id = newShopId();
  const inheritLang = activeShop(registry).lang;
  const shop: ShopEntry = {
    id,
    name: input.name.trim(),
    ownerName: (input.ownerName ?? "").trim(),
    dbName: `${FIRST_SHOP_DB}-${id}`,
    createdAt: new Date().toISOString(),
    fresh: true,
    lang: inheritLang,
  };
  registry.shops.push(shop);
  registry.activeShopId = shop.id;
  saveRegistry(registry, storage);
  return shop;
}

export function switchShop(
  shopId: string,
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  const registry = loadRegistry(storage);
  if (!registry.shops.some((s) => s.id === shopId)) return false;
  registry.activeShopId = shopId;
  saveRegistry(registry, storage);
  return true;
}

/** Keep the registry display name in step with meta.shopName/ownerName. */
export function syncActiveShopNames(
  name: string,
  ownerName: string,
  storage: KeyValueStorage | null = defaultStorage(),
): void {
  const registry = loadRegistry(storage);
  const shop = activeShop(registry);
  if (shop.name === name && shop.ownerName === ownerName) return;
  shop.name = name;
  shop.ownerName = ownerName;
  saveRegistry(registry, storage);
}

export function renameShop(
  shopId: string,
  name: string,
  storage: KeyValueStorage | null = defaultStorage(),
): boolean {
  const registry = loadRegistry(storage);
  const shop = registry.shops.find((s) => s.id === shopId);
  if (!shop || !name.trim()) return false;
  shop.name = name.trim();
  saveRegistry(registry, storage);
  return true;
}

/**
 * Remove a shop from the registry and queue its database for deletion.
 * The last shop can never be deleted this way — factory reset is the
 * path for that. If the active shop is removed, another shop becomes
 * active and the caller must reload before the queued DB is deleted.
 */
export function removeShop(
  shopId: string,
  storage: KeyValueStorage | null = defaultStorage(),
): { removed: ShopEntry; wasActive: boolean } | null {
  const registry = loadRegistry(storage);
  if (registry.shops.length <= 1) return null;
  const index = registry.shops.findIndex((s) => s.id === shopId);
  if (index < 0) return null;
  const [removed] = registry.shops.splice(index, 1);
  const wasActive = registry.activeShopId === shopId;
  if (wasActive) registry.activeShopId = registry.shops[0].id;
  if (!registry.pendingDeleteDbNames.includes(removed.dbName)) {
    registry.pendingDeleteDbNames.push(removed.dbName);
  }
  saveRegistry(registry, storage);
  return { removed, wasActive };
}

/** Database names waiting to be deleted; clears the queue. */
export function takePendingDeleteDbNames(
  storage: KeyValueStorage | null = defaultStorage(),
): string[] {
  const registry = loadRegistry(storage);
  const names = registry.pendingDeleteDbNames.filter(
    (n) => n !== activeShop(registry).dbName,
  );
  if (registry.pendingDeleteDbNames.length > 0) {
    registry.pendingDeleteDbNames = [];
    saveRegistry(registry, storage);
  }
  return names;
}

/** Factory reset of the registry: one fresh shop, old DBs queued for deletion. */
export function resetRegistry(
  storage: KeyValueStorage | null = defaultStorage(),
): ShopRegistry {
  const old = loadRegistry(storage);
  const registry = emptyRegistry();
  registry.shops[0].fresh = true;
  registry.pendingDeleteDbNames = old.shops
    .map((s) => s.dbName)
    .filter((n) => n !== registry.shops[0].dbName);
  saveRegistry(registry, storage);
  return registry;
}

/** Save the UI language for the currently open shop only. */
export function setActiveShopLang(
  lang: "bn" | "en",
  storage: KeyValueStorage | null = defaultStorage(),
): void {
  const registry = loadRegistry(storage);
  activeShop(registry).lang = lang;
  saveRegistry(registry, storage);
}
