/**
 * Backup export / import (spec 14.4) — pure functions, no Dexie/DOM here so
 * the round-trip and validation are unit-testable. The DB read/write wrapper
 * lives in src/db/backupService.ts.
 *
 * Warning (spec Section 15): anyone with the backup file can see the shop
 * hisab. The UI says this before export and before restore.
 */
export const BACKUP_FORMAT = "dispensary-hisab-backup";
export const BACKUP_VERSION = 2;

/** Every Dexie table that goes into a full backup, in restore-safe order. */
export const BACKUP_TABLES = [
  "products",
  "suppliers",
  "batches",
  "stockMovements",
  "sales",
  "saleItems",
  "purchases",
  "purchaseItems",
  "supplierLedger",
  "supplierReturns",
  "saleReturns",
  "cashLedger",
  "heldBills",
  "antibioticRegister",
  "shoppingListItems",
  "dayCloses",
  "events",
  "meta",
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];
export type BackupTables = Record<BackupTableName, Record<string, unknown>[]>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  app: string;
  /** Device that exported this bundle (Phase 7; absent in v1 backups). */
  deviceId?: string;
  shopName?: string;
  tables: BackupTables;
}

export interface BackupPreview {
  exportedAt: string;
  productCount: number;
  saleCount: number;
  purchaseCount: number;
  supplierCount: number;
  eventCount: number;
  deviceId: string;
  shopName: string;
  totalRows: number;
}

export class BackupError extends Error {}

export function emptyBackupTables(): BackupTables {
  const tables = {} as BackupTables;
  for (const name of BACKUP_TABLES) tables[name] = [];
  return tables;
}

export function buildBackup(
  tables: Partial<Record<BackupTableName, Record<string, unknown>[]>>,
  exportedAt: string,
  meta: { deviceId?: string; shopName?: string } = {},
): BackupFile {
  const full = emptyBackupTables();
  for (const name of BACKUP_TABLES) {
    const rows = tables[name] ?? [];
    if (!Array.isArray(rows)) {
      throw new BackupError(`Backup table "${name}" is not a list`);
    }
    full[name] = rows;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    app: "dispensary-hisab",
    ...(meta.deviceId ? { deviceId: meta.deviceId } : {}),
    ...(meta.shopName ? { shopName: meta.shopName } : {}),
    tables: full,
  };
}

export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parse + validate a backup file. Throws BackupError with a simple message
 * on any problem; the caller must not touch current data when this throws
 * (spec: corrupt restore file -> reject, current data unchanged).
 * Unknown extra tables/fields are ignored so newer backups stay readable.
 */
export function parseBackup(jsonText: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new BackupError("ফাইলটি পড়া যাচ্ছে না — এটি সঠিক ব্যাকআপ ফাইল নয়");
  }
  if (!isPlainObject(raw)) {
    throw new BackupError("ব্যাকআপ ফাইলের গঠন ঠিক নয়");
  }
  if (raw.format !== BACKUP_FORMAT) {
    throw new BackupError("এটি ডিসপেনসারি হিসাব অ্যাপের ব্যাকআপ ফাইল নয়");
  }
  if (typeof raw.version !== "number" || raw.version < 1) {
    throw new BackupError("ব্যাকআপ ফাইলের ভার্সন বোঝা যাচ্ছে না");
  }
  if (raw.version > BACKUP_VERSION) {
    throw new BackupError(
      "ব্যাকআপটি নতুন ভার্সনের — আগে অ্যাপ আপডেট করুন, তারপর রিস্টোর করুন",
    );
  }
  if (!isPlainObject(raw.tables)) {
    throw new BackupError("ব্যাকআপে ডাটা টেবিল পাওয়া যায়নি");
  }
  const tables = emptyBackupTables();
  for (const name of BACKUP_TABLES) {
    const rows = raw.tables[name];
    if (rows === undefined) continue; // older backup without this table
    if (!Array.isArray(rows)) {
      throw new BackupError(`ব্যাকআপের "${name}" অংশটি নষ্ট`);
    }
    for (const row of rows) {
      if (!isPlainObject(row)) {
        throw new BackupError(`ব্যাকআপের "${name}" অংশে ভুল ডাটা আছে`);
      }
      const key = name === "meta" ? row.key : row.id;
      if (typeof key !== "string" || key.length === 0) {
        throw new BackupError(`ব্যাকআপের "${name}" অংশে আইডি ছাড়া ডাটা আছে`);
      }
    }
    tables[name] = rows as Record<string, unknown>[];
  }
  return {
    format: BACKUP_FORMAT,
    version: raw.version,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : "",
    app: "dispensary-hisab",
    ...(typeof raw.deviceId === "string" ? { deviceId: raw.deviceId } : {}),
    ...(typeof raw.shopName === "string" ? { shopName: raw.shopName } : {}),
    tables,
  };
}

export function previewBackup(backup: BackupFile): BackupPreview {
  const totalRows = BACKUP_TABLES.reduce(
    (sum, name) => sum + backup.tables[name].length,
    0,
  );
  return {
    exportedAt: backup.exportedAt,
    productCount: backup.tables.products.length,
    saleCount: backup.tables.sales.length,
    purchaseCount: backup.tables.purchases.length,
    supplierCount: backup.tables.suppliers.length,
    eventCount: backup.tables.events?.length ?? 0,
    deviceId: backup.deviceId ?? "",
    shopName: backup.shopName ?? "",
    totalRows,
  };
}

// ---------------------------------------------------------------------------
// CSV exports (spec 14.4: stock, sale, purchase, supplier due).
// UTF-8 BOM so Excel shows Bangla correctly. Money stays in paisa columns
// plus a taka column for humans; ids keep rows traceable.
// ---------------------------------------------------------------------------

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
): string {
  const lines = [headers, ...rows].map((row) => row.map(csvEscape).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function num(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function str(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : "";
}
function taka(paisa: number): string {
  return (paisa / 100).toFixed(2);
}

export function stockCsv(tables: BackupTables): string {
  const productById = new Map(tables.products.map((p) => [str(p, "id"), p]));
  const supplierById = new Map(tables.suppliers.map((s) => [str(s, "id"), s]));
  const rows = tables.batches.map((batch) => {
    const product = productById.get(str(batch, "productId"));
    const supplier = supplierById.get(str(batch, "supplierId"));
    return [
      product ? `${str(product, "brandName")} ${str(product, "strength")}` : "",
      product ? str(product, "genericName") : "",
      product ? str(product, "company") : "",
      str(batch, "batchNumber"),
      str(batch, "expiryYearMonth"),
      str(batch, "status"),
      num(batch, "quantityBaseUnits"),
      num(batch, "looseQuantityBaseUnits"),
      taka(num(batch, "mrpPerBaseUnitPaisa")),
      taka(num(batch, "totalCostRemainingPaisa")),
      supplier ? str(supplier, "name") : "",
      str(batch, "id"),
    ];
  });
  return toCsv(
    [
      "medicine",
      "generic",
      "company",
      "batch_number",
      "expiry_yyyy_mm",
      "status",
      "quantity_pieces",
      "loose_pieces",
      "mrp_per_piece_taka",
      "cost_value_taka",
      "supplier",
      "batch_id",
    ],
    rows,
  );
}

export function salesCsv(tables: BackupTables): string {
  const itemCount = new Map<string, number>();
  for (const item of tables.saleItems) {
    const saleId = str(item, "saleId");
    itemCount.set(saleId, (itemCount.get(saleId) ?? 0) + 1);
  }
  const rows = tables.sales.map((sale) => [
    str(sale, "businessDate"),
    str(sale, "createdAt"),
    str(sale, "status"),
    itemCount.get(str(sale, "id")) ?? 0,
    taka(num(sale, "subtotalPaisa")),
    taka(num(sale, "discountPaisa")),
    taka(num(sale, "totalPaisa")),
    taka(num(sale, "cashReceivedPaisa")),
    taka(num(sale, "changePaisa")),
    taka(num(sale, "bakiPaisa")),
    str(sale, "bakiName"),
    str(sale, "id"),
  ]);
  return toCsv(
    [
      "business_date",
      "created_at",
      "status",
      "item_lines",
      "subtotal_taka",
      "discount_taka",
      "total_taka",
      "cash_received_taka",
      "change_taka",
      "baki_taka",
      "baki_name",
      "sale_id",
    ],
    rows,
  );
}

export function purchasesCsv(tables: BackupTables): string {
  const supplierById = new Map(tables.suppliers.map((s) => [str(s, "id"), s]));
  const rows = tables.purchases.map((purchase) => {
    const supplier = supplierById.get(str(purchase, "supplierId"));
    return [
      str(purchase, "businessDate"),
      str(purchase, "sourceType"),
      str(purchase, "status"),
      supplier ? str(supplier, "name") : "",
      str(purchase, "invoiceNumber"),
      taka(num(purchase, "totalBillPaisa")),
      taka(num(purchase, "cashPaidPaisa")),
      taka(num(purchase, "duePaisa")),
      taka(num(purchase, "transportExpensePaisa")),
      str(purchase, "id"),
    ];
  });
  return toCsv(
    [
      "business_date",
      "source",
      "status",
      "supplier",
      "memo_number",
      "bill_taka",
      "cash_paid_taka",
      "due_taka",
      "transport_taka",
      "purchase_id",
    ],
    rows,
  );
}

/** Current balance per supplier: opening due + signed ledger deltas. */
export function supplierBalances(
  tables: BackupTables,
): { supplierId: string; name: string; balancePaisa: number }[] {
  const balances = new Map<string, number>();
  for (const supplier of tables.suppliers) {
    balances.set(str(supplier, "id"), num(supplier, "openingDuePaisa"));
  }
  for (const entry of tables.supplierLedger) {
    const supplierId = str(entry, "supplierId");
    balances.set(
      supplierId,
      (balances.get(supplierId) ?? 0) + num(entry, "balanceDeltaPaisa"),
    );
  }
  return tables.suppliers.map((supplier) => ({
    supplierId: str(supplier, "id"),
    name: str(supplier, "name"),
    balancePaisa: balances.get(str(supplier, "id")) ?? 0,
  }));
}

export function supplierDueCsv(tables: BackupTables): string {
  const rows = supplierBalances(tables).map((row) => [
    row.name,
    taka(row.balancePaisa),
    row.balancePaisa > 0 ? "due" : row.balancePaisa < 0 ? "advance" : "clear",
    row.supplierId,
  ]);
  return toCsv(["supplier", "balance_taka", "state", "supplier_id"], rows);
}
