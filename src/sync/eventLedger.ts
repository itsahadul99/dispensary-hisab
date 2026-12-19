/**
 * Phase 7: sync-ready event ledger + idempotent merge (pure, no Dexie/DOM).
 *
 * Every shop mutation appends one SyncEventRecord with a unique id, the
 * device that made it, a timestamp and a sync status ("pending" until the
 * event has been included in an export bundle or a future Supabase sync).
 * The export bundle carries the full tables PLUS this ledger, so importing
 * the same bundle twice adds nothing the second time: rows and events are
 * deduplicated by id.
 *
 * Merge conflict rules (deterministic, documented in README):
 * - Append-only tables (sales, purchases, cash/supplier/stock ledgers,
 *   day closes, antibiotic register, events): union by id. Same id with
 *   different content keeps the local row and counts as a conflict.
 * - Mutable tables (products, batches, suppliers, shopping list, held
 *   bills): last-writer-wins by `updatedAt`; exact ties break by comparing
 *   the JSON text, so both devices reach the same result.
 * - Meta: local-only keys (deviceId, preRestoreBackup, lastExportAt,
 *   lastRestoreAt, seededV1) are never overwritten by an import; shop
 *   name / device name / checklists merge by `updatedAt`.
 */

export type SyncStatus = "pending" | "synced";

export type SyncEventType =
  | "sale_completed"
  | "sale_undone"
  | "bill_held"
  | "held_bill_deleted"
  | "purchase_completed"
  | "pending_purchase_completed"
  | "supplier_added"
  | "supplier_edited"
  | "supplier_payment"
  | "supplier_return"
  | "customer_return"
  | "catalog_imported"
  | "memo_photo_attached"
  | "memo_photo_removed"
  | "shopping_list_changed"
  | "cash_entry_added"
  | "cash_entry_voided"
  | "day_closed"
  | "product_added"
  | "opening_stock_added"
  | "stock_edited"
  | "batch_quarantined"
  | "batch_destroyed"
  | "expiry_fixed"
  | "demo_data_deleted"
  | "backup_restored"
  | "bundle_merged"
  | "settings_changed"
  | "backfill";

export interface SyncEventRecord {
  id: string;
  deviceId: string;
  type: SyncEventType | string;
  entityType: string;
  entityId: string | null;
  /** Small JSON-safe summary (ids, totals in paisa). Never a password. */
  payload: Record<string, unknown>;
  syncStatus: SyncStatus;
  createdAt: string;
}

export interface NewSyncEvent {
  deviceId: string;
  type: SyncEventType;
  entityType: string;
  entityId?: string | null;
  payload?: Record<string, unknown>;
}

export function createSyncEvent(
  input: NewSyncEvent,
  nowIso: string,
  id: string,
): SyncEventRecord {
  return {
    id,
    deviceId: input.deviceId,
    type: input.type,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    payload: input.payload ?? {},
    syncStatus: "pending",
    createdAt: nowIso,
  };
}

/** Deterministic order: time, then device, then id. */
export function sortEvents(
  events: SyncEventRecord[],
): SyncEventRecord[] {
  return [...events].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) ||
      a.deviceId.localeCompare(b.deviceId) ||
      a.id.localeCompare(b.id),
  );
}

export interface EventMergeResult {
  merged: SyncEventRecord[];
  added: number;
  duplicates: number;
  conflicts: number;
}

/**
 * Union two event ledgers by id. Importing the same bundle twice adds 0
 * events the second time. Same id + different content keeps local.
 */
export function mergeEvents(
  existing: SyncEventRecord[],
  incoming: SyncEventRecord[],
): EventMergeResult {
  const byId = new Map<string, SyncEventRecord>();
  for (const event of existing) byId.set(event.id, event);
  let added = 0;
  let duplicates = 0;
  let conflicts = 0;
  for (const event of incoming) {
    const local = byId.get(event.id);
    if (!local) {
      // An imported event has already travelled; it is not pending here.
      byId.set(event.id, { ...event, syncStatus: "synced" });
      added += 1;
    } else if (JSON.stringify(local) === JSON.stringify(event) ||
      JSON.stringify({ ...local, syncStatus: event.syncStatus }) ===
        JSON.stringify(event)) {
      duplicates += 1;
    } else {
      conflicts += 1;
    }
  }
  return { merged: sortEvents([...byId.values()]), added, duplicates, conflicts };
}

export function countPendingEvents(events: SyncEventRecord[]): number {
  return events.filter((e) => e.syncStatus === "pending").length;
}

/**
 * Deterministic backfill events for data that existed before Phase 7.
 * Ids are derived from table + row id, so running backfill again (or
 * merging a bundle that already contains them) creates no duplicates.
 */
export function backfillEventsFromTables(
  tables: Record<string, Record<string, unknown>[]>,
): SyncEventRecord[] {
  const sources: { table: string; type: SyncEventType; entityType: string }[] = [
    { table: "sales", type: "sale_completed", entityType: "sale" },
    { table: "purchases", type: "purchase_completed", entityType: "purchase" },
    { table: "cashLedger", type: "cash_entry_added", entityType: "cashLedger" },
    { table: "supplierLedger", type: "supplier_payment", entityType: "supplierLedger" },
    { table: "stockMovements", type: "stock_edited", entityType: "stockMovement" },
    { table: "dayCloses", type: "day_closed", entityType: "dayClose" },
  ];
  const events: SyncEventRecord[] = [];
  for (const source of sources) {
    for (const row of tables[source.table] ?? []) {
      const rowId = typeof row.id === "string" ? row.id : "";
      if (!rowId) continue;
      events.push({
        id: `evt-backfill-${source.table}-${rowId}`,
        deviceId:
          typeof row.deviceId === "string" && row.deviceId
            ? row.deviceId
            : "unknown-device",
        type: "backfill",
        entityType: source.entityType,
        entityId: rowId,
        payload: { backfilledFrom: source.table, originalType: source.type },
        syncStatus: "pending",
        createdAt:
          typeof row.createdAt === "string" && row.createdAt
            ? row.createdAt
            : "1970-01-01T00:00:00.000Z",
      });
    }
  }
  return sortEvents(events);
}

// ---------------------------------------------------------------------------
// Table merge (import without replacing local data)
// ---------------------------------------------------------------------------

export const APPEND_ONLY_TABLES = [
  "stockMovements",
  "sales",
  "saleItems",
  "purchases",
  "purchaseItems",
  "supplierLedger",
  "cashLedger",
  "antibioticRegister",
  "dayCloses",
  "supplierReturns",
  "saleReturns",
] as const;

export const MUTABLE_TABLES = [
  "products",
  "batches",
  "suppliers",
  "shoppingListItems",
  "heldBills",
] as const;

/** Meta keys that belong to this install only; import never overwrites. */
export const LOCAL_ONLY_META_KEYS = new Set([
  "deviceId",
  "preRestoreBackup",
  "lastExportAt",
  "lastRestoreAt",
  "seededV1",
  "eventBackfillV1",
]);

export interface TableMergeSummary {
  addedRows: number;
  updatedRows: number;
  duplicateRows: number;
  conflictRows: number;
  addedEvents: number;
  duplicateEvents: number;
  conflictEvents: number;
}

export interface TableMergeResult {
  tables: Record<string, Record<string, unknown>[]>;
  events: SyncEventRecord[];
  summary: TableMergeSummary;
}

function rowId(row: Record<string, unknown>): string {
  return typeof row.id === "string" ? row.id : "";
}

function updatedAtOf(row: Record<string, unknown>): string {
  return typeof row.updatedAt === "string" ? row.updatedAt : "";
}

/** True when the incoming mutable row should replace the local one. */
export function incomingWins(
  local: Record<string, unknown>,
  incoming: Record<string, unknown>,
): boolean {
  const localAt = updatedAtOf(local);
  const incomingAt = updatedAtOf(incoming);
  if (incomingAt !== localAt) return incomingAt > localAt;
  // Exact tie: deterministic JSON comparison, same answer on both devices.
  return JSON.stringify(incoming) > JSON.stringify(local);
}

/**
 * Merge an imported bundle into local tables. Pure: inputs are not mutated.
 * Running it again with the same bundle adds/updates nothing.
 */
export function mergeTables(
  local: Record<string, Record<string, unknown>[]>,
  incoming: Record<string, Record<string, unknown>[]>,
): TableMergeResult {
  const summary: TableMergeSummary = {
    addedRows: 0,
    updatedRows: 0,
    duplicateRows: 0,
    conflictRows: 0,
    addedEvents: 0,
    duplicateEvents: 0,
    conflictEvents: 0,
  };
  const tables: Record<string, Record<string, unknown>[]> = {};

  for (const name of APPEND_ONLY_TABLES) {
    const byId = new Map<string, Record<string, unknown>>();
    for (const row of local[name] ?? []) byId.set(rowId(row), row);
    for (const row of incoming[name] ?? []) {
      const id = rowId(row);
      const existing = byId.get(id);
      if (!existing) {
        byId.set(id, row);
        summary.addedRows += 1;
      } else if (JSON.stringify(existing) === JSON.stringify(row)) {
        summary.duplicateRows += 1;
      } else {
        summary.conflictRows += 1; // keep local, never silently rewrite
      }
    }
    tables[name] = [...byId.values()];
  }

  for (const name of MUTABLE_TABLES) {
    const byId = new Map<string, Record<string, unknown>>();
    for (const row of local[name] ?? []) byId.set(rowId(row), row);
    for (const row of incoming[name] ?? []) {
      const id = rowId(row);
      const existing = byId.get(id);
      if (!existing) {
        byId.set(id, row);
        summary.addedRows += 1;
      } else if (JSON.stringify(existing) === JSON.stringify(row)) {
        summary.duplicateRows += 1;
      } else if (incomingWins(existing, row)) {
        byId.set(id, row);
        summary.updatedRows += 1;
      } else {
        summary.duplicateRows += 1; // local is newer; incoming skipped
      }
    }
    tables[name] = [...byId.values()];
  }

  // Meta: local-only keys stay; shared keys merge by updatedAt.
  const metaByKey = new Map<string, Record<string, unknown>>();
  for (const row of local.meta ?? []) {
    if (typeof row.key === "string") metaByKey.set(row.key, row);
  }
  for (const row of incoming.meta ?? []) {
    const key = typeof row.key === "string" ? row.key : "";
    if (!key || LOCAL_ONLY_META_KEYS.has(key)) continue;
    const existing = metaByKey.get(key);
    if (!existing) {
      metaByKey.set(key, row);
      summary.addedRows += 1;
    } else if (JSON.stringify(existing) === JSON.stringify(row)) {
      summary.duplicateRows += 1;
    } else if (incomingWins(existing, row)) {
      metaByKey.set(key, row);
      summary.updatedRows += 1;
    } else {
      summary.duplicateRows += 1;
    }
  }
  tables.meta = [...metaByKey.values()];

  const eventResult = mergeEvents(
    (local.events ?? []) as unknown as SyncEventRecord[],
    (incoming.events ?? []) as unknown as SyncEventRecord[],
  );
  summary.addedEvents = eventResult.added;
  summary.duplicateEvents = eventResult.duplicates;
  summary.conflictEvents = eventResult.conflicts;
  tables.events = eventResult.merged as unknown as Record<string, unknown>[];

  return { tables, events: eventResult.merged, summary };
}

/** Plain Bangla result line shown after a merge import. */
export function mergeSummaryBangla(summary: TableMergeSummary): string {
  const parts = [
    `নতুন ${summary.addedRows}টি রেকর্ড যোগ হয়েছে`,
    `${summary.updatedRows}টি আপডেট হয়েছে`,
    `${summary.duplicateRows}টি আগেই ছিল, বাদ দেওয়া হয়েছে`,
  ];
  if (summary.conflictRows > 0) {
    parts.push(
      `${summary.conflictRows}টি রেকর্ড দুই ডিভাইসে আলাদা ছিল — এই ডিভাইসেরটাই রাখা হয়েছে`,
    );
  }
  parts.push(
    `ইভেন্ট: নতুন ${summary.addedEvents}টি, আগের ${summary.duplicateEvents}টি বাদ`,
  );
  return parts.join("। ") + "।";
}

// ---------------------------------------------------------------------------
// First-run + pilot checklists (spec section 19)
// ---------------------------------------------------------------------------

export interface ChecklistItem {
  id: string;
  label: string;
  hint: string;
}

export const FIRST_RUN_CHECKLIST: ChecklistItem[] = [
  {
    id: "shop-name",
    label: "দোকানের নাম দিন",
    hint: "সেটিংসে দোকান ও ডিভাইসের নাম লিখুন",
  },
  {
    id: "demo-delete",
    label: "Demo ডাটা মুছুন",
    hint: "আসল হিসাব শুরুর আগে Demo ওষুধ মুছে ফেলুন",
  },
  {
    id: "opening-stock",
    label: "প্রথম ওষুধ ও স্টক যোগ করুন",
    hint: "মালিকের সাথে গুনে সিল করা স্ট্রিপ + খোলা পিস আলাদা করে তুলুন",
  },
  {
    id: "supplier-due",
    label: "সরবরাহকারীর আগের বাকি তুলুন",
    hint: "যার কাছে যত বাকি আছে, opening due হিসেবে বসান",
  },
  {
    id: "opening-cash",
    label: "ড্রয়ারের শুরুর টাকা তুলুন",
    hint: "আজকের হিসাব স্ক্রিনে opening cash দিন",
  },
  {
    id: "first-backup",
    label: "প্রথম ব্যাকআপ ফাইল নিন",
    hint: "ব্যাকআপ ফাইল নিরাপদ জায়গায় রাখুন — যার কাছে থাকবে সে হিসাব দেখতে পারবে",
  },
];

export const PILOT_CHECKLIST: ChecklistItem[] = [
  {
    id: "count-opening-stock",
    label: "মালিকের সাথে বসে opening stock গুনুন",
    hint: "সিল করা স্ট্রিপ আর খোলা পিস আলাদা করে গুনুন, মেয়াদসহ তুলুন",
  },
  {
    id: "supplier-opening-due",
    label: "সরবরাহকারীর opening due তুলুন",
    hint: "খাতা/মেমো দেখে প্রত্যেক সরবরাহকারীর বাকি বসান",
  },
  {
    id: "train-owner",
    label: "মালিককে শুধু বিক্রি, কেনা, দিন-শেষ শেখান",
    hint: "প্রথমে এই তিনটাই — বাকি পরে",
  },
  {
    id: "parallel-khata",
    label: "১৪ দিন অ্যাপ + কাগজের খাতা দুটোই চালান",
    hint: "খাতা বন্ধ করবেন না, মিলিয়ে দেখার জন্য রাখুন",
  },
  {
    id: "daily-check",
    label: "প্রতিদিন ক্যাশ, খোলা পিস, সরবরাহকারী বাকি মেলান",
    hint: "বেশি চলা ওষুধের খোলা পিস গুনে দেখুন",
  },
  {
    id: "fix-blockers-only",
    label: "শুধু প্রতিদিনের কাজ আটকায় এমন সমস্যা ঠিক করুন",
    hint: "নতুন ফিচারের লোভে পাইলট থামাবেন না",
  },
  {
    id: "day14-ask",
    label: "১৪ দিন পর মালিককে জিজ্ঞেস করুন: রাখবেন কি, টাকা দেবেন কি",
    hint: "বিক্রি ২০ সেকেন্ডের নিচে, স্টক অমিল ২%-এর নিচে, ক্যাশের পার্থক্য ব্যাখ্যা করা যায় কিনা দেখুন",
  },
];

export type ChecklistState = Record<string, boolean>;

export function parseChecklistState(json: string | null | undefined): ChecklistState {
  if (!json) return {};
  try {
    const raw = JSON.parse(json) as unknown;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
    const state: ChecklistState = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value === true) state[key] = true;
    }
    return state;
  } catch {
    return {};
  }
}

export function toggleChecklistItem(
  state: ChecklistState,
  itemId: string,
): ChecklistState {
  const next = { ...state };
  if (next[itemId]) delete next[itemId];
  else next[itemId] = true;
  return next;
}

/** Facts read from the actual shop data, used to auto-tick setup steps. */
export interface SetupFacts {
  shopName: string;
  hasDemoData: boolean;
  hasRealStock: boolean;
  hasSupplierDue: boolean;
  hasOpeningCash: boolean;
  lastExportAt: string | null;
}

/**
 * First-run checklist state derived from real data, merged over the manual
 * ticks: a step the shopkeeper already did (deleted demo data, set the shop
 * name, added stock, took a backup…) ticks itself, so the checklist never
 * sits at 0/6 after the work is done. Manual ticks are kept.
 */
export function deriveFirstRunChecklist(
  facts: SetupFacts,
  manual: ChecklistState = {},
): ChecklistState {
  const derived: ChecklistState = { ...manual };
  if (facts.shopName.trim()) derived["shop-name"] = true;
  if (!facts.hasDemoData) derived["demo-delete"] = true;
  if (facts.hasRealStock) derived["opening-stock"] = true;
  if (facts.hasSupplierDue) derived["supplier-due"] = true;
  if (facts.hasOpeningCash) derived["opening-cash"] = true;
  if (facts.lastExportAt) derived["first-backup"] = true;
  return derived;
}

export function checklistProgress(
  items: ChecklistItem[],
  state: ChecklistState,
): { done: number; total: number } {
  return {
    done: items.filter((item) => state[item.id]).length,
    total: items.length,
  };
}

// ---------------------------------------------------------------------------
// Storage quota + Supabase adapter config (off unless keys are provided)
// ---------------------------------------------------------------------------

export type StorageLevel = "ok" | "warn" | "full" | "unknown";

export function storageHealth(
  usageBytes: number | null,
  quotaBytes: number | null,
): { level: StorageLevel; percentUsed: number | null; messageBangla: string } {
  if (
    usageBytes === null ||
    quotaBytes === null ||
    !Number.isFinite(usageBytes) ||
    !Number.isFinite(quotaBytes) ||
    quotaBytes <= 0
  ) {
    return {
      level: "unknown",
      percentUsed: null,
      messageBangla: "ডিভাইসের জায়গা কতটা বাকি জানা যাচ্ছে না",
    };
  }
  const percentUsed = Math.min(100, Math.round((usageBytes / quotaBytes) * 100));
  if (percentUsed >= 95) {
    return {
      level: "full",
      percentUsed,
      messageBangla:
        "ডিভাইসের জায়গা প্রায় শেষ — এখনই ব্যাকআপ নিন, তারপর অপ্রয়োজনীয় ফাইল মুছুন",
    };
  }
  if (percentUsed >= 80) {
    return {
      level: "warn",
      percentUsed,
      messageBangla: "ডিভাইসের জায়গা কমে আসছে — ব্যাকআপ ফাইল নিয়ে রাখুন",
    };
  }
  return {
    level: "ok",
    percentUsed,
    messageBangla: "ডিভাইসের জায়গা ঠিক আছে",
  };
}

export interface SupabaseSyncConfig {
  enabled: boolean;
  url: string | null;
  reasonBangla: string;
}

/**
 * Supabase sync stays OFF unless both env keys are provided at build time.
 * No key is invented here; see README "Supabase sync (optional)".
 */
export function supabaseSyncConfig(env: {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}): SupabaseSyncConfig {
  const url = env.VITE_SUPABASE_URL?.trim() || null;
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() || null;
  if (!url || !anonKey) {
    return {
      enabled: false,
      url: null,
      reasonBangla:
        "অনলাইন সিঙ্ক বন্ধ আছে — এখন ফাইল export/import দিয়েই ডিভাইস বদলানো যাবে",
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {
      enabled: false,
      url: null,
      reasonBangla: "Supabase ঠিকানা ঠিক নয় — অনলাইন সিঙ্ক বন্ধ আছে",
    };
  }
  if (parsed.protocol !== "https:") {
    return {
      enabled: false,
      url: null,
      reasonBangla: "Supabase ঠিকানা https হতে হবে — অনলাইন সিঙ্ক বন্ধ আছে",
    };
  }
  return {
    enabled: true,
    url,
    reasonBangla: "Supabase সিঙ্ক চালু করার চাবি পাওয়া গেছে",
  };
}
