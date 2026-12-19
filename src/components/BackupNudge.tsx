import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { hasRealShopData, shareBackup } from "../db/backupService";
import { getMetaValue } from "../db/eventService";
import { useLiveData } from "../db/useLiveData";
import { backupStatus, needsBackupNudge } from "../domain/backupHealth";

/** Banner asking for a backup when the last one is missing or stale. */
export function BackupNudge({ compact = false }: { compact?: boolean }) {
  const { data } = useLiveData(async () => ({
    last: await getMetaValue("lastExportAt"),
    real: await hasRealShopData(),
  }));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (!data) return null;
  const status = backupStatus(data.last, new Date(), data.real);
  if (!needsBackupNudge(status) && !note) return null;

  async function run() {
    setBusy(true);
    setNote("");
    try {
      const outcome = await shareBackup();
      setNote(
        outcome === "cancelled"
          ? "ব্যাকআপ পাঠানো হয়নি"
          : "ব্যাকআপ নেওয়া হয়েছে। ফাইলটি নিরাপদ জায়গায় (WhatsApp/Drive) রাখুন।",
      );
    } catch {
      setNote("ব্যাকআপ তৈরি হয়নি, আবার চেষ্টা করুন");
    } finally {
      setBusy(false);
    }
  }

  const severe = status.level === "never" || status.level === "old";
  return (
    <section
      aria-label="ব্যাকআপ"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3 ${
        severe ? "bg-dangerbg" : "bg-warnbg"
      }`}
    >
      <p
        className={`flex items-start gap-2 text-lg font-semibold ${
          severe ? "text-dangerink" : "text-warnink"
        }`}
      >
        <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
        <span>{note || status.messageBangla}</span>
      </p>
      {needsBackupNudge(status) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className={`min-h-12 rounded-xl bg-accent px-5 font-bold text-white disabled:opacity-40 ${
            compact ? "" : "w-full sm:w-auto"
          }`}
        >
          {busy ? "অপেক্ষা করুন…" : "এখনই ব্যাকআপ নিন"}
        </button>
      ) : null}
    </section>
  );
}
