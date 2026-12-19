import {
  BACKUP_TABLES,
  buildBackup,
  serializeBackup,
  type BackupFile,
  type BackupTableName,
  type BackupTables,
} from "../sync/exportImport";
import {
  mergeTables,
  type TableMergeSummary,
} from "../sync/eventLedger";
import { db, getDeviceId, type DispensaryDb } from "./database";
import { getMetaValue, markAllEventsSynced, recordEvent } from "./eventService";
import { saveOrShareFile, type ShareOutcome } from "../platform/platform";

/** Read every backup table from Dexie into plain rows. */
export async function readAllTables(
  database: DispensaryDb = db,
): Promise<BackupTables> {
  const tables = {} as BackupTables;
  for (const name of BACKUP_TABLES) {
    tables[name] = (await database.table(name).toArray()) as Record<
      string,
      unknown
    >[];
  }
  return tables;
}

export async function exportBackupJson(
  database: DispensaryDb = db,
  options: { markExported?: boolean } = {},
): Promise<{ filename: string; json: string; backup: BackupFile }> {
  const exportedAt = new Date().toISOString();
  const [tables, deviceId, shopName] = await Promise.all([
    readAllTables(database),
    getDeviceId(database),
    getMetaValue("shopName", database),
  ]);
  const backup = buildBackup(tables, exportedAt, {
    deviceId,
    shopName: shopName ?? undefined,
  });
  // Events inside this bundle are no longer pending on this device.
  // Skipped while the owner may still cancel the share sheet; the caller
  // then marks the backup done only once it really left the app.
  if (options.markExported !== false) await markAllEventsSynced(database);
  const date = exportedAt.slice(0, 10);
  return {
    filename: `dispensary-hisab-backup-${date}.json`,
    json: serializeBackup(backup),
    backup,
  };
}

/**
 * Replace ALL current data with the backup, in one transaction.
 * Before replacing, an auto snapshot of the current data is kept in the
 * meta table (`preRestoreBackup`) so a wrong restore can be undone by
 * exporting/restoring that snapshot (spec 14.4). The snapshot is written
 * after the restore, into the restored meta table, so it survives.
 * Validation must already have passed (parseBackup) before calling this.
 */
export async function restoreBackup(
  backup: BackupFile,
  database: DispensaryDb = db,
): Promise<void> {
  const localDeviceId = await getDeviceId(database);
  const currentSnapshot = serializeBackup(
    buildBackup(await readAllTables(database), new Date().toISOString(), {
      deviceId: localDeviceId,
    }),
  );
  const tableNames: BackupTableName[] = [...BACKUP_TABLES];
  await database.transaction(
    "rw",
    tableNames.map((name) => database.table(name)),
    async () => {
      for (const name of tableNames) {
        const table = database.table(name);
        await table.clear();
        const rows = backup.tables[name];
        if (rows.length > 0) await table.bulkPut(rows);
      }
      await database.meta.put({
        key: "preRestoreBackup",
        value: currentSnapshot,
        updatedAt: new Date().toISOString(),
      });
      await database.meta.put({
        key: "lastRestoreAt",
        value: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      // This install keeps its own device identity across a restore.
      await database.meta.put({
        key: "deviceId",
        value: localDeviceId,
        updatedAt: new Date().toISOString(),
      });
    },
  );
  await recordEvent(database, {
    type: "backup_restored",
    entityType: "backup",
    payload: { exportedAt: backup.exportedAt, fromDeviceId: backup.deviceId ?? null },
  });
}

/**
 * Merge-import a bundle from another device WITHOUT replacing local data.
 * Idempotent: importing the same bundle twice adds nothing the second
 * time (rows and events dedupe by id; see sync/eventLedger.ts rules).
 * Validation (parseBackup) must already have passed.
 */
export async function mergeImportBackup(
  backup: BackupFile,
  database: DispensaryDb = db,
): Promise<TableMergeSummary> {
  const local = await readAllTables(database);
  const result = mergeTables(
    local as Record<string, Record<string, unknown>[]>,
    backup.tables as Record<string, Record<string, unknown>[]>,
  );
  const tableNames: BackupTableName[] = [...BACKUP_TABLES];
  await database.transaction(
    "rw",
    tableNames.map((name) => database.table(name)),
    async () => {
      for (const name of tableNames) {
        const rows = result.tables[name] ?? [];
        if (rows.length > 0) await database.table(name).bulkPut(rows);
      }
    },
  );
  await recordEvent(database, {
    type: "bundle_merged",
    entityType: "backup",
    payload: {
      exportedAt: backup.exportedAt,
      fromDeviceId: backup.deviceId ?? null,
      addedRows: result.summary.addedRows,
      updatedRows: result.summary.updatedRows,
      duplicateRows: result.summary.duplicateRows,
      addedEvents: result.summary.addedEvents,
    },
  });
  return result.summary;
}

/**
 * Export the full backup and hand it to the share sheet (WhatsApp, Drive,
 * Files) or a download. The "last backup" time only moves forward once the
 * file actually left the app, never when the owner cancels.
 */
export async function shareBackup(
  database: DispensaryDb = db,
): Promise<ShareOutcome> {
  const { filename, json } = await exportBackupJson(database, {
    markExported: false,
  });
  const outcome = await saveOrShareFile(
    filename,
    json,
    "application/json",
    "দোকানের হিসাবের ব্যাকআপ",
  );
  if (outcome !== "cancelled") await markAllEventsSynced(database);
  return outcome;
}

/** True once the shop has entered anything worth losing. */
export async function hasRealShopData(
  database: DispensaryDb = db,
): Promise<boolean> {
  const [sales, purchases, realProducts] = await Promise.all([
    database.sales.count(),
    database.purchases.count(),
    database.products.filter((p) => !p.isDemo).count(),
  ]);
  return sales > 0 || purchases > 0 || realProducts > 0;
}

/** Browser download helper for export files. */
export function downloadTextFile(
  filename: string,
  text: string,
  mimeType: string,
): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
