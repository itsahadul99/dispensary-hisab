import { describe, expect, it } from "vitest";
import {
  BACKUP_VERSION,
  buildBackup,
  parseBackup,
  previewBackup,
  serializeBackup,
} from "../sync/exportImport";
import {
  FIRST_RUN_CHECKLIST,
  PILOT_CHECKLIST,
  backfillEventsFromTables,
  checklistProgress,
  countPendingEvents,
  createSyncEvent,
  incomingWins,
  mergeEvents,
  mergeSummaryBangla,
  mergeTables,
  parseChecklistState,
  storageHealth,
  supabaseSyncConfig,
  toggleChecklistItem,
  type SyncEventRecord,
} from "../sync/eventLedger";

function event(
  id: string,
  overrides: Partial<SyncEventRecord> = {},
): SyncEventRecord {
  return {
    id,
    deviceId: "device-phone",
    type: "sale_completed",
    entityType: "sale",
    entityId: "sale-1",
    payload: { totalPaisa: 5000 },
    syncStatus: "pending",
    createdAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

describe("Phase 7 event ledger", () => {
  it("creates pending events with device id and payload", () => {
    const created = createSyncEvent(
      {
        deviceId: "device-laptop",
        type: "purchase_completed",
        entityType: "purchase",
        entityId: "purchase-1",
        payload: { duePaisa: 12000 },
      },
      "2026-12-15T11:00:00.000Z",
      "evt-1",
    );
    expect(created.syncStatus).toBe("pending");
    expect(created.deviceId).toBe("device-laptop");
    expect(countPendingEvents([created, event("evt-2", { syncStatus: "synced" })])).toBe(1);
  });

  it("merging the same events twice duplicates nothing", () => {
    const incoming = [event("evt-1"), event("evt-2")];
    const first = mergeEvents([], incoming);
    expect(first.added).toBe(2);
    expect(first.merged.every((e) => e.syncStatus === "synced")).toBe(true);
    const second = mergeEvents(first.merged, incoming);
    expect(second.added).toBe(0);
    expect(second.duplicates).toBe(2);
    expect(second.merged).toHaveLength(2);
  });

  it("same event id with different content keeps local and counts conflict", () => {
    const local = [event("evt-1", { syncStatus: "synced" })];
    const incoming = [event("evt-1", { payload: { totalPaisa: 9999 } })];
    const result = mergeEvents(local, incoming);
    expect(result.conflicts).toBe(1);
    expect(result.merged[0].payload.totalPaisa).toBe(5000);
  });

  it("backfill ids are deterministic so re-running adds nothing new", () => {
    const tables = {
      sales: [{ id: "sale-1", deviceId: "device-phone", createdAt: "2026-12-14T09:00:00.000Z" }],
      cashLedger: [{ id: "cash-1", createdAt: "2026-12-14T09:01:00.000Z" }],
    };
    const first = backfillEventsFromTables(tables);
    const second = backfillEventsFromTables(tables);
    expect(first.map((e) => e.id)).toEqual(second.map((e) => e.id));
    expect(first[0].id).toBe("evt-backfill-sales-sale-1");
    const merged = mergeEvents(first, second);
    expect(merged.added).toBe(0);
  });
});

describe("Phase 7 merge import", () => {
  const local = {
    products: [{ id: "p1", brandName: "Napa", updatedAt: "2026-12-15T10:00:00.000Z" }],
    batches: [{ id: "b1", quantityBaseUnits: 90, updatedAt: "2026-12-15T10:00:00.000Z" }],
    sales: [{ id: "s1", totalPaisa: 5000 }],
    meta: [
      { key: "deviceId", value: "device-laptop", updatedAt: "2026-12-15T10:00:00.000Z" },
      { key: "shopName", value: "Old Name", updatedAt: "2026-12-14T10:00:00.000Z" },
    ],
    events: [event("evt-1", { syncStatus: "synced" })] as unknown as Record<string, unknown>[],
  };
  const incoming = {
    products: [
      { id: "p1", brandName: "Napa", updatedAt: "2026-12-15T10:00:00.000Z" },
      { id: "p2", brandName: "Sergel", updatedAt: "2026-12-15T12:00:00.000Z" },
    ],
    batches: [{ id: "b1", quantityBaseUnits: 80, updatedAt: "2026-12-15T12:00:00.000Z" }],
    sales: [
      { id: "s1", totalPaisa: 5000 },
      { id: "s2", totalPaisa: 3000 },
    ],
    meta: [
      { key: "deviceId", value: "device-phone", updatedAt: "2026-12-15T12:00:00.000Z" },
      { key: "shopName", value: "Rahim Medicine", updatedAt: "2026-12-15T12:00:00.000Z" },
    ],
    events: [event("evt-1"), event("evt-2")] as unknown as Record<string, unknown>[],
  };

  it("adds new rows, updates newer mutable rows, keeps local device id", () => {
    const result = mergeTables(local, incoming);
    expect(result.summary.addedRows).toBe(2); // p2 + s2
    expect(result.summary.updatedRows).toBe(2); // batch b1 + shopName
    expect(result.summary.addedEvents).toBe(1);
    expect(result.summary.duplicateEvents).toBe(1);
    const meta = Object.fromEntries(
      result.tables.meta.map((row) => [row.key, row.value]),
    );
    expect(meta.deviceId).toBe("device-laptop");
    expect(meta.shopName).toBe("Rahim Medicine");
    expect(result.tables.batches[0].quantityBaseUnits).toBe(80);
    expect(mergeSummaryBangla(result.summary)).toContain("নতুন");
  });

  it("importing the same bundle again is a no-op", () => {
    const first = mergeTables(local, incoming);
    const second = mergeTables(first.tables, incoming);
    expect(second.summary.addedRows).toBe(0);
    expect(second.summary.updatedRows).toBe(0);
    expect(second.summary.addedEvents).toBe(0);
    expect(second.tables.sales).toHaveLength(2);
    expect(second.events).toHaveLength(2);
  });

  it("append-only conflict keeps the local row", () => {
    const result = mergeTables(
      { sales: [{ id: "s1", totalPaisa: 5000 }] },
      { sales: [{ id: "s1", totalPaisa: 9999 }] },
    );
    expect(result.summary.conflictRows).toBe(1);
    expect(result.tables.sales[0].totalPaisa).toBe(5000);
  });

  it("older mutable row never overwrites a newer local row", () => {
    expect(
      incomingWins(
        { id: "p1", updatedAt: "2026-12-15T12:00:00.000Z" },
        { id: "p1", updatedAt: "2026-12-15T10:00:00.000Z" },
      ),
    ).toBe(false);
    const result = mergeTables(
      { products: [{ id: "p1", brandName: "New", updatedAt: "2026-12-15T12:00:00.000Z" }] },
      { products: [{ id: "p1", brandName: "Old", updatedAt: "2026-12-15T10:00:00.000Z" }] },
    );
    expect(result.tables.products[0].brandName).toBe("New");
  });
});

describe("Phase 7 backup bundle v2", () => {
  it("round-trips events + device/shop metadata", () => {
    const backup = buildBackup(
      { events: [event("evt-1")] as unknown as Record<string, unknown>[] },
      "2026-12-15T12:00:00.000Z",
      { deviceId: "device-phone", shopName: "Rahim Medicine" },
    );
    expect(backup.version).toBe(BACKUP_VERSION);
    const restored = parseBackup(serializeBackup(backup));
    expect(restored.tables.events).toHaveLength(1);
    expect(restored.deviceId).toBe("device-phone");
    expect(previewBackup(restored).eventCount).toBe(1);
    expect(previewBackup(restored).shopName).toBe("Rahim Medicine");
  });

  it("still reads a v1 backup without events as empty ledger", () => {
    const v1 = JSON.stringify({
      format: "dispensary-hisab-backup",
      version: 1,
      exportedAt: "2026-12-14T10:00:00.000Z",
      app: "dispensary-hisab",
      tables: { products: [{ id: "p1" }] },
    });
    const restored = parseBackup(v1);
    expect(restored.tables.events).toEqual([]);
    expect(restored.tables.products).toHaveLength(1);
  });

  it("corrupted import file is rejected with a Bangla message", () => {
    expect(() => parseBackup("{not json")).toThrow(/পড়া যাচ্ছে না/);
    expect(() => parseBackup('{"format":"x","version":2,"tables":{}}')).toThrow(
      /ব্যাকআপ ফাইল নয়/,
    );
  });
});

describe("Phase 7 pilot + hardening helpers", () => {
  it("checklists toggle, persist-parse and report progress", () => {
    let state = toggleChecklistItem({}, "shop-name");
    state = toggleChecklistItem(state, "demo-delete");
    expect(checklistProgress(FIRST_RUN_CHECKLIST, state).done).toBe(2);
    state = toggleChecklistItem(state, "shop-name");
    expect(state["shop-name"]).toBeUndefined();
    expect(parseChecklistState(JSON.stringify(state))).toEqual(state);
    expect(parseChecklistState("broken")).toEqual({});
    expect(parseChecklistState(null)).toEqual({});
    expect(PILOT_CHECKLIST).toHaveLength(7);
  });

  it("storage health warns before the device is full", () => {
    expect(storageHealth(10, 100).level).toBe("ok");
    expect(storageHealth(85, 100).level).toBe("warn");
    expect(storageHealth(97, 100).level).toBe("full");
    expect(storageHealth(null, null).level).toBe("unknown");
    expect(storageHealth(10, 0).level).toBe("unknown");
  });

  it("Supabase sync is off without keys and never invents them", () => {
    expect(supabaseSyncConfig({}).enabled).toBe(false);
    expect(
      supabaseSyncConfig({ VITE_SUPABASE_URL: "https://x.supabase.co" })
        .enabled,
    ).toBe(false);
    expect(
      supabaseSyncConfig({
        VITE_SUPABASE_URL: "http://x.supabase.co",
        VITE_SUPABASE_ANON_KEY: "anon",
      }).enabled,
    ).toBe(false);
    const on = supabaseSyncConfig({
      VITE_SUPABASE_URL: "https://x.supabase.co",
      VITE_SUPABASE_ANON_KEY: "anon",
    });
    expect(on.enabled).toBe(true);
    expect(on.url).toBe("https://x.supabase.co");
  });
});
