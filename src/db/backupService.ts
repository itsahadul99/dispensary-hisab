import {
  BACKUP_TABLES,
  buildBackup,
  serializeBackup,
  type BackupFile,
  type BackupTableName,
  type BackupTables,
} from '../sync/exportImport';
import { db, type DispensaryDb } from './database';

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
): Promise<{ filename: string; json: string; backup: BackupFile }> {
  const exportedAt = new Date().toISOString();
  const backup = buildBackup(await readAllTables(database), exportedAt);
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
  const currentSnapshot = serializeBackup(
    buildBackup(await readAllTables(database), new Date().toISOString()),
  );
  const tableNames: BackupTableName[] = [...BACKUP_TABLES];
  await database.transaction(
    'rw',
    tableNames.map((name) => database.table(name)),
    async () => {
      for (const name of tableNames) {
        const table = database.table(name);
        await table.clear();
        const rows = backup.tables[name];
        if (rows.length > 0) await table.bulkPut(rows);
      }
      await database.meta.put({
        key: 'preRestoreBackup',
        value: currentSnapshot,
        updatedAt: new Date().toISOString(),
      });
      await database.meta.put({
        key: 'lastRestoreAt',
        value: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    },
  );
}

/** Browser download helper for export files. */
export function downloadTextFile(
  filename: string,
  text: string,
  mimeType: string,
): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
