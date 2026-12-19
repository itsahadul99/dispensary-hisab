/** Backup freshness rules (pure). A shop with real data and no recent
 * backup is one lost phone away from losing everything. */

export type BackupLevel = "none_needed" | "never" | "ok" | "stale" | "old";

export interface BackupStatus {
  level: BackupLevel;
  daysSince: number | null;
  messageBangla: string;
}

export const BACKUP_STALE_DAYS = 3;
export const BACKUP_OLD_DAYS = 7;

export function backupStatus(
  lastExportAt: string | null,
  now: Date,
  hasRealData: boolean,
): BackupStatus {
  if (!hasRealData) {
    return { level: "none_needed", daysSince: null, messageBangla: "" };
  }
  if (!lastExportAt) {
    return {
      level: "never",
      daysSince: null,
      messageBangla:
        "এখনো কোনো ব্যাকআপ নেওয়া হয়নি। ফোন হারালে বা নষ্ট হলে সব হিসাব চলে যাবে।",
    };
  }
  const last = Date.parse(lastExportAt);
  if (Number.isNaN(last)) {
    return {
      level: "never",
      daysSince: null,
      messageBangla: "শেষ ব্যাকআপের তারিখ পাওয়া যায়নি। এখনই ব্যাকআপ নিন।",
    };
  }
  const days = Math.max(
    0,
    Math.floor((now.getTime() - last) / (24 * 60 * 60 * 1000)),
  );
  if (days >= BACKUP_OLD_DAYS) {
    return {
      level: "old",
      daysSince: days,
      messageBangla: `শেষ ব্যাকআপ ${days} দিন আগে। আজই ব্যাকআপ নিন।`,
    };
  }
  if (days >= BACKUP_STALE_DAYS) {
    return {
      level: "stale",
      daysSince: days,
      messageBangla: `শেষ ব্যাকআপ ${days} দিন আগে।`,
    };
  }
  return { level: "ok", daysSince: days, messageBangla: "ব্যাকআপ হালনাগাদ আছে" };
}

export function needsBackupNudge(status: BackupStatus): boolean {
  return (
    status.level === "never" ||
    status.level === "stale" ||
    status.level === "old"
  );
}
