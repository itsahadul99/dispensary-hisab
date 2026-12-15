import {
  backfillEventsFromTables,
  countPendingEvents,
  createSyncEvent,
  type NewSyncEvent,
  type SyncEventRecord,
} from "../sync/eventLedger";
import { db, getDeviceId, newId, type DispensaryDb } from "./database";

/**
 * Append one event to the sync ledger. Called by every mutation service
 * after its own write succeeds. A ledger failure must never make the user
 * retry a sale/purchase that already saved, so failures are swallowed
 * (the table data itself is still exported in full in every bundle).
 */
export async function recordEvent(
  database: DispensaryDb,
  input: Omit<NewSyncEvent, "deviceId"> & { deviceId?: string },
): Promise<void> {
  try {
    const deviceId = input.deviceId ?? (await getDeviceId(database));
    const event = createSyncEvent(
      { ...input, deviceId },
      new Date().toISOString(),
      newId("evt"),
    );
    await database.events.add(event);
  } catch {
    // Best-effort audit trail; see comment above.
  }
}

/**
 * One-time backfill for data created before Phase 7. Deterministic event
 * ids make a second run (or a merge with a bundle that has them) a no-op.
 * Existing shop data is only read, never changed.
 */
export async function ensureEventBackfill(
  database: DispensaryDb = db,
): Promise<number> {
  const done = await database.meta.get("eventBackfillV1");
  if (done) return 0;
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const name of [
    "sales",
    "purchases",
    "cashLedger",
    "supplierLedger",
    "stockMovements",
    "dayCloses",
  ] as const) {
    tables[name] = (await database.table(name).toArray()) as Record<
      string,
      unknown
    >[];
  }
  const events = backfillEventsFromTables(tables);
  const existingIds = new Set(
    (await database.events.toArray()).map((e) => e.id),
  );
  const fresh = events.filter((e) => !existingIds.has(e.id));
  await database.transaction(
    "rw",
    database.events,
    database.meta,
    async () => {
      if (fresh.length > 0) await database.events.bulkAdd(fresh);
      await database.meta.put({
        key: "eventBackfillV1",
        value: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    },
  );
  return fresh.length;
}

export interface SyncStatusView {
  deviceId: string;
  shopName: string;
  deviceName: string;
  pendingEventCount: number;
  totalEventCount: number;
  lastExportAt: string | null;
  lastRestoreAt: string | null;
}

export async function getSyncStatus(
  database: DispensaryDb = db,
): Promise<SyncStatusView> {
  const [deviceId, events, shop, device, lastExport, lastRestore] =
    await Promise.all([
      getDeviceId(database),
      database.events.toArray(),
      database.meta.get("shopName"),
      database.meta.get("deviceName"),
      database.meta.get("lastExportAt"),
      database.meta.get("lastRestoreAt"),
    ]);
  return {
    deviceId,
    shopName: shop?.value ?? "",
    deviceName: device?.value ?? "",
    pendingEventCount: countPendingEvents(events),
    totalEventCount: events.length,
    lastExportAt: lastExport?.value ?? null,
    lastRestoreAt: lastRestore?.value ?? null,
  };
}

/** Save a meta value and record it in the event ledger. */
export async function setMetaWithEvent(
  key: string,
  value: string,
  database: DispensaryDb = db,
): Promise<void> {
  await database.meta.put({
    key,
    value,
    updatedAt: new Date().toISOString(),
  });
  await recordEvent(database, {
    type: "settings_changed",
    entityType: "meta",
    entityId: key,
    payload: { key },
  });
}

export async function getMetaValue(
  key: string,
  database: DispensaryDb = db,
): Promise<string | null> {
  const row = await database.meta.get(key);
  return row?.value ?? null;
}

/**
 * After a successful export, included events are no longer pending.
 * The full bundle can be re-exported any time, so a lost file loses
 * nothing; pending simply means "not in any export yet".
 */
export async function markAllEventsSynced(
  database: DispensaryDb = db,
): Promise<number> {
  const pending = (await database.events.toArray()).filter(
    (e) => e.syncStatus === "pending",
  );
  if (pending.length > 0) {
    await database.events.bulkPut(
      pending.map((e): SyncEventRecord => ({ ...e, syncStatus: "synced" })),
    );
  }
  await database.meta.put({
    key: "lastExportAt",
    value: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return pending.length;
}
