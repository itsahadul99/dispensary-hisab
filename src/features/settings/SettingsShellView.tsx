import { confirmDialog } from "../../ui/dialogs";
import { dateLocale } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/StatusBadge";
import { Collapsible } from "../../ui/Collapsible";
import { ReceiptSettings } from "./ReceiptSettings";
import { BackupNudge } from "../../components/BackupNudge";
import { CatalogImportCard } from "./CatalogImportCard";
import { SecurityCard } from "./SecurityCard";
import { ShopsCard } from "./ShopsCard";
import { StorageCard } from "./StorageCard";
import { SHORTCUT_HELP } from "../../app/shortcuts";
import { ChecklistCard } from "../../components/ChecklistCard";
import {
  downloadTextFile,
  exportBackupJson,
  shareBackup,
  mergeImportBackup,
  readAllTables,
  restoreBackup,
} from "../../db/backupService";
import {
  getMetaValue,
  getSyncStatus,
  setMetaWithEvent,
} from "../../db/eventService";
import {
  deriveFirstRunChecklist,
  FIRST_RUN_CHECKLIST,
  mergeSummaryBangla,
  parseChecklistState,
  storageHealth,
  toggleChecklistItem,
  type ChecklistState,
} from "../../sync/eventLedger";
import { currentSupabaseConfig } from "../../sync/supabaseSync";
import { deleteDemoData } from "../../db/seed";
import { getHomeCounts, getSetupFacts } from "../../db/repositories";
import { useLiveData } from "../../db/useLiveData";
import {
  BackupError,
  parseBackup,
  previewBackup,
  purchasesCsv,
  salesCsv,
  stockCsv,
  supplierDueCsv,
  type BackupFile,
} from "../../sync/exportImport";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const btnCls =
  "min-h-12 rounded-xl px-5 font-bold transition-colors active:scale-[0.98] disabled:opacity-40";

export function SettingsShellView({
  onBack,
  onNavigate,
}: {
  onBack: () => void;
  onNavigate?: (screen: "stock", detail?: string) => void;
}) {
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");
  const [pendingRestore, setPendingRestore] = useState<BackupFile | null>(null);
  const [pendingMerge, setPendingMerge] = useState<BackupFile | null>(null);
  const [shopName, setShopName] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [namesLoaded, setNamesLoaded] = useState(false);
  const [firstRun, setFirstRun] = useState<ChecklistState>({});
  const [storageText, setStorageText] = useState("");
  const [busy, setBusy] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const mergeFileRef = useRef<HTMLInputElement>(null);
  const { data: counts } = useLiveData(() => getHomeCounts());
  const { data: setupFacts } = useLiveData(() => getSetupFacts());
  const firstRunDerived = setupFacts
    ? deriveFirstRunChecklist(setupFacts, firstRun)
    : firstRun;
  const { data: syncStatus } = useLiveData(() => getSyncStatus());

  useEffect(() => {
    void (async () => {
      setFirstRun(parseChecklistState(await getMetaValue("firstRunChecklist")));
      setOwnerName((await getMetaValue("ownerName")) ?? "");
    })();
    if (navigator.storage?.estimate) {
      void navigator.storage
        .estimate()
        .then((estimate) => {
          const health = storageHealth(
            estimate.usage ?? null,
            estimate.quota ?? null,
          );
          setStorageText(
            health.percentUsed === null
              ? health.messageBangla
              : `${health.messageBangla} (জায়গার ${health.percentUsed}% ব্যবহার হয়েছে)`,
          );
        })
        .catch(() => setStorageText(""));
    }
  }, []);

  useEffect(() => {
    if (syncStatus && !namesLoaded) {
      setShopName(syncStatus.shopName);
      setDeviceName(syncStatus.deviceName);
      setNamesLoaded(true);
    }
  }, [syncStatus, namesLoaded]);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function fail(error: unknown, fallback: string) {
    setErrorText(
      error instanceof BackupError || error instanceof Error
        ? error.message
        : fallback,
    );
  }

  async function removeDemo() {
    const ok = await confirmDialog({
      title: "Demo ডাটা মুছবেন?",
      message: "Demo ওষুধ ও Demo স্টক মুছে যাবে। আপনার নিজের যোগ করা ডাটা থাকবে।",
      confirmLabel: "মুছুন",
      tone: "danger",
    });
    if (!ok) return;
    await deleteDemoData();
    setMessage("Demo ডাটা মুছে গেছে");
  }

  async function exportJson() {
    setBusy(true);
    setErrorText("");
    try {
      const { filename, json } = await exportBackupJson();
      downloadTextFile(filename, json, "application/json");
      setMessage(
        "ব্যাকআপ ফাইল ডাউনলোড হয়েছে। সাবধান: যার কাছে এই ফাইল থাকবে, সে দোকানের সব হিসাব দেখতে পারবে।",
      );
    } catch (error) {
      fail(error, "ব্যাকআপ তৈরি হয়নি");
    } finally {
      setBusy(false);
    }
  }

  async function shareJson() {
    setBusy(true);
    setErrorText("");
    try {
      const outcome = await shareBackup();
      setMessage(
        outcome === "cancelled"
          ? "ব্যাকআপ পাঠানো হয়নি"
          : "ব্যাকআপ নেওয়া হয়েছে। ফাইলটি নিজের WhatsApp/Drive-এ রাখুন। সাবধান: যার কাছে এই ফাইল থাকবে, সে দোকানের সব হিসাব দেখতে পারবে।",
      );
    } catch (error) {
      fail(error, "ব্যাকআপ তৈরি হয়নি");
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv(kind: "stock" | "sales" | "purchases" | "due") {
    setBusy(true);
    setErrorText("");
    try {
      const tables = await readAllTables();
      const date = new Date().toISOString().slice(0, 10);
      const files = {
        stock: [`stock-${date}.csv`, stockCsv(tables)],
        sales: [`sales-${date}.csv`, salesCsv(tables)],
        purchases: [`purchases-${date}.csv`, purchasesCsv(tables)],
        due: [`supplier-due-${date}.csv`, supplierDueCsv(tables)],
      } as const;
      const [filename, csv] = files[kind];
      downloadTextFile(filename, csv, "text/csv;charset=utf-8");
      setMessage(`${filename} ডাউনলোড হয়েছে`);
    } catch (error) {
      fail(error, "তালিকা ফাইল তৈরি হয়নি");
    } finally {
      setBusy(false);
    }
  }

  async function onRestoreFile(file: File) {
    setErrorText("");
    setMessage("");
    try {
      const backup = parseBackup(await file.text());
      setPendingRestore(backup);
    } catch (error) {
      setPendingRestore(null);
      fail(error, "ব্যাকআপ ফাইল পড়া যায়নি — বর্তমান ডাটা আগের মতোই আছে");
    }
  }

  async function confirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    setErrorText("");
    try {
      await restoreBackup(pendingRestore);
      setPendingRestore(null);
      setMessage(
        "রিস্টোর হয়ে গেছে রিস্টোরের আগের ডাটার একটি স্ন্যাপশট অ্যাপের ভিতরে রাখা আছে।",
      );
    } catch (error) {
      fail(error, "রিস্টোর হয়নি — বর্তমান ডাটা আগের মতোই আছে");
    } finally {
      setBusy(false);
    }
  }

  async function saveNames() {
    setBusy(true);
    setErrorText("");
    try {
      await setMetaWithEvent("shopName", shopName.trim());
      await setMetaWithEvent("ownerName", ownerName.trim());
      await setMetaWithEvent("deviceName", deviceName.trim());
      setMessage("দোকান ও ডিভাইসের নাম সেভ হয়েছে");
    } catch (error) {
      fail(error, "নাম সেভ হয়নি");
    } finally {
      setBusy(false);
    }
  }

  async function toggleChecklist(itemId: string) {
    const next = toggleChecklistItem(firstRun, itemId);
    setFirstRun(next);
    try {
      await setMetaWithEvent("firstRunChecklist", JSON.stringify(next));
    } catch (error) {
      fail(error, "চেকলিস্ট সেভ হয়নি");
    }
  }

  async function onMergeFile(file: File) {
    setErrorText("");
    setMessage("");
    try {
      const backup = parseBackup(await file.text());
      setPendingMerge(backup);
    } catch (error) {
      setPendingMerge(null);
      fail(
        error,
        "ফাইলটি পড়া যায়নি — বর্তমান ডাটা আগের মতোই আছে, কিছু বদলায়নি",
      );
    }
  }

  async function confirmMerge() {
    if (!pendingMerge) return;
    setBusy(true);
    setErrorText("");
    try {
      const summary = await mergeImportBackup(pendingMerge);
      setPendingMerge(null);
      setMessage(`দুই ডিভাইসের হিসাব মেলানো হয়ে গেছে। ${mergeSummaryBangla(summary)}`);
    } catch (error) {
      fail(error, "হিসাব মেলানো হয়নি — বর্তমান ডাটা আগের মতোই আছে");
    } finally {
      setBusy(false);
    }
  }

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallPrompt(null);
  }

  const preview = pendingRestore ? previewBackup(pendingRestore) : null;
  const mergePreview = pendingMerge ? previewBackup(pendingMerge) : null;
  const supabase = currentSupabaseConfig();

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="সেটিংস ও ব্যাকআপ"
        subtitle="ব্যাকআপ, রিস্টোর আর ডেমো ডাটা"
        onBack={onBack}
      />
      <p className="rounded-xl bg-accentsoft px-4 py-3 text-lg font-semibold text-accentdark">
        আপনার হিসাব এই ডিভাইসেই সেভ থাকে। ফোন হারালে ফিরে পেতে নিয়মিত ব্যাকআপ নিন।
      </p>
      {message ? (
        <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">
          {message}
        </p>
      ) : null}
      {errorText ? (
        <p className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {errorText}
        </p>
      ) : null}

      <BackupNudge />

      <div className="mx-auto space-y-3">
        <Collapsible title="ব্যাকআপ ও রিস্টোর" summary="ফোন হারালে সব ফিরে পেতে — নিয়মিত ব্যাকআপ নিন" defaultOpen>
        <div className="space-y-3">
          <p className="text-base text-ink2">
            ফোন হারিয়ে গেলে বা নতুন ল্যাপটপে গেলে এই ফাইল দিয়ে সব ফিরে পাবেন।
            সাবধান: যার কাছে ব্যাকআপ ফাইল থাকবে, সে দোকানের সব হিসাব দেখতে পারবে।
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void shareJson()}
            className={`${btnCls} bg-accent text-white`}
          >
            ব্যাকআপ নিন ও পাঠান (WhatsApp / Drive)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void exportJson()}
            className={`${btnCls} border border-line bg-card`}
          >
            ব্যাকআপ ফাইল ডাউনলোড করুন
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void exportCsv("stock")}
              className={`${btnCls} border border-line bg-card`}
            >
              স্টকের তালিকা (Excel ফাইল)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void exportCsv("sales")}
              className={`${btnCls} border border-line bg-card`}
            >
              বিক্রির তালিকা (Excel ফাইল)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void exportCsv("purchases")}
              className={`${btnCls} border border-line bg-card`}
            >
              কেনার তালিকা (Excel ফাইল)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void exportCsv("due")}
              className={`${btnCls} border border-line bg-card`}
            >
              বাকির তালিকা (Excel ফাইল)
            </button>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-base text-ink2">
            রিস্টোর করলে বর্তমান সব ডাটা বদলে ব্যাকআপের ডাটা বসবে। রিস্টোরের আগে
            বর্তমান ডাটার স্ন্যাপশট অ্যাপের ভিতরে রাখা হবে।
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onRestoreFile(file);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={`${btnCls} border-2 border-warnink bg-card text-warnink`}
          >
            ব্যাকআপ ফাইল বেছে নিন
          </button>
          {preview ? (
            <div className="space-y-2 rounded-xl bg-warnbg p-3">
              <p className="font-bold text-warnink">রিস্টোরের আগে দেখে নিন</p>
              <p className="text-base font-semibold text-warnink">
                ব্যাকআপের তারিখ:{" "}
                {preview.exportedAt
                  ? new Date(preview.exportedAt).toLocaleString(dateLocale())
                  : "জানা নাই"}
                <br />
                ওষুধ {preview.productCount}টি • বিক্রি {preview.saleCount}টি •
                কেনা {preview.purchaseCount}টি • সরবরাহকারী{" "}
                {preview.supplierCount}জন
              </p>
              {preview.shopName &&
              shopName.trim() &&
              preview.shopName.trim() !== shopName.trim() ? (
                <p className="text-base font-bold text-dangerink">
                  সাবধান: এই ব্যাকআপ "{preview.shopName}" দোকানের, কিন্তু এখন
                  খোলা আছে "{shopName.trim()}"। রিস্টোর করলে এই দোকানের ডাটা
                  মুছে ওই দোকানের ডাটা বসবে। অন্য দোকানে রিস্টোর করতে চাইলে
                  আগে উপরের তালিকা থেকে সেই দোকানে যান।
                </p>
              ) : null}
              <p className="text-base font-bold text-dangerink">
                সাবধান: বর্তমান ডাটা মুছে এই ব্যাকআপের ডাটা বসবে।
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmRestore()}
                  className={`${btnCls} bg-red-700 text-white`}
                >
                  হ্যাঁ, রিস্টোর করুন
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingRestore(null)}
                  className={`${btnCls} border border-line bg-card`}
                >
                  বাতিল
                </button>
              </div>
            </div>
          ) : null}
        </div>
        <StorageCard storageText={storageText} />
        </Collapsible>
        <Collapsible title="রসিদ প্রিন্ট" summary="কাগজের সাইজ ও লেখার সাইজ ঠিক করুন">
          <ReceiptSettings />
        </Collapsible>
        <Collapsible title="দোকান ও ডিভাইস" summary="দোকানের নাম, ডিভাইসের নাম">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block font-bold">দোকানের নাম</span>
            <input
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="যেমন: রহিম মেডিসিন কর্নার"
              className="min-h-14 w-full rounded-xl border border-line bg-raised px-4 text-lg"
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-bold">মালিকের নাম</span>
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="আপনার নাম"
              className="min-h-14 w-full rounded-xl border border-line bg-raised px-4 text-lg"
            />
          </label>
          <label className="block">
            <span className="mb-1 block font-bold">এই ডিভাইসের নাম</span>
            <input
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="যেমন: কাউন্টারের ফোন / ল্যাপটপ"
              className="min-h-14 w-full rounded-xl border border-line bg-raised px-4 text-lg"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveNames()}
            className={`${btnCls} bg-accent text-white`}
          >
            নাম সেভ করুন
          </button>
          <dl className="space-y-1 text-base text-ink2">
            <div>
              <dt className="inline font-bold text-ink">ডিভাইস আইডি: </dt>
              <dd className="inline break-all">
                {syncStatus?.deviceId ?? "…"}
              </dd>
            </div>
            <div>
              <dt className="inline font-bold text-ink">পাঠানো বাকি ইভেন্ট: </dt>
              <dd className="inline tabular-nums">
                {syncStatus?.pendingEventCount ?? 0}টি (মোট{" "}
                {syncStatus?.totalEventCount ?? 0}টি)
              </dd>
            </div>
            <div>
              <dt className="inline font-bold text-ink">শেষ ব্যাকআপ: </dt>
              <dd className="inline">
                {syncStatus?.lastExportAt
                  ? new Date(syncStatus.lastExportAt).toLocaleString(dateLocale())
                  : "এখনো নেওয়া হয়নি"}
              </dd>
            </div>
            {storageText ? <p>{storageText}</p> : null}
            <p>{supabase.reasonBangla}</p>
          </dl>
        </div>
        </Collapsible>
        <Collapsible title="দোকানসমূহ" summary="দোকান বদলান, নতুন দোকান, মুছুন, নতুন করে শুরু">
        <ShopsCard />
        </Collapsible>
        <Collapsible title="পিন লক ও নিরাপত্তা" summary="অ্যাপ খুলতে পিন, স্বয়ংক্রিয় লক">
        <SecurityCard />
        </Collapsible>
        <Collapsible title="অন্য ডিভাইসের হিসাব মেলান" summary="অন্য ডিভাইসের ব্যাকআপ এই ডিভাইসে যোগ করুন">
        <div className="space-y-3">
          <p className="text-base text-ink2">
            ফোনে বিক্রি করে ল্যাপটপে, বা ল্যাপটপ থেকে ফোনে — ব্যাকআপ ফাইল মেলালে
            শুধু নতুন ডাটা যোগ হবে। একই ফাইল দুইবার মেলালেও ডাটা
            দুইবার যোগ হবে না, আর এই ডিভাইসের ডাটা মুছবে না।
          </p>
          <input
            ref={mergeFileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onMergeFile(file);
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => mergeFileRef.current?.click()}
            className={`${btnCls} bg-accent text-white`}
          >
            মেলানোর ফাইল বেছে নিন
          </button>
          {mergePreview ? (
            <div className="space-y-2 rounded-xl bg-accentsoft p-3">
              <p className="font-bold text-accentdark">মেলানোর আগে দেখে নিন</p>
              <p className="text-base font-semibold text-accentdark">
                {mergePreview.shopName
                  ? `দোকান: ${mergePreview.shopName} • `
                  : ""}
                ফাইলের তারিখ:{" "}
                {mergePreview.exportedAt
                  ? new Date(mergePreview.exportedAt).toLocaleString(dateLocale())
                  : "জানা নাই"}
                <br />
                ওষুধ {mergePreview.productCount}টি • বিক্রি{" "}
                {mergePreview.saleCount}টি • কেনা {mergePreview.purchaseCount}
                টি • ইভেন্ট {mergePreview.eventCount}টি
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void confirmMerge()}
                  className={`${btnCls} bg-accent text-white`}
                >
                  হ্যাঁ, হিসাব মেলান
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingMerge(null)}
                  className={`${btnCls} border border-line bg-card`}
                >
                  বাতিল
                </button>
              </div>
            </div>
          ) : null}
        </div>
        </Collapsible>
        <Collapsible title="ওষুধের তালিকা যোগ করুন" summary="Excel ফাইল থেকে একসাথে ওষুধ যোগ করুন">
        <CatalogImportCard />
        </Collapsible>
        <Collapsible title="শুরু ও ডেমো ডাটা" summary="প্রথম সেটআপ, ডেমো ডাটা মুছুন">
        <ChecklistCard
          title="প্রথম সেটআপ চেকলিস্ট"
          subtitle="নতুন দোকানে অ্যাপ বসানোর সময় একে একে শেষ করুন।"
          items={FIRST_RUN_CHECKLIST}
          state={firstRunDerived}
          onToggle={(id) => void toggleChecklist(id)}
        />


        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate?.("stock")}
              className="min-h-12 rounded-xl bg-raised px-4 font-bold tabular-nums">
              ওষুধ: {counts?.productCount ?? 0} টি
            </button>
            <button type="button" onClick={() => onNavigate?.("stock", "low")}
              className="min-h-12 rounded-xl bg-raised px-4 font-bold tabular-nums">
              স্টক কম: {counts?.lowStockCount ?? 0} টি
            </button>
            <button type="button" onClick={() => onNavigate?.("stock", "near_expiry")}
              className="min-h-12 rounded-xl bg-raised px-4 font-bold tabular-nums">
              মেয়াদ সতর্কতা: {counts?.nearExpiryCount ?? 0} টি
            </button>
          </div>
          <p className="text-base text-ink2">
            ডেমো মুছলে শুধু নমুনা ওষুধ/স্টক যাবে — আপনার নিজের যোগ করা
            ওষুধ, বিক্রি, কেনা ও হিসাব থাকবে। পুরো অ্যাপ নতুন করে শুরু
            করতে চাইলে আগে ব্যাকআপ নিয়ে রিস্টোর/ডাটা পরিষ্কারের কথা ভাবুন।
          </p>
          <button
            type="button"
            onClick={() => void removeDemo()}
            className={`${btnCls} bg-red-700 text-white`}
          >
            ডেমো ডাটা মুছুন
          </button>
        </div>
        </Collapsible>
        <Collapsible title="ল্যাপটপে ইনস্টল ও শর্টকাট" summary="ইনস্টল ও কিবোর্ড শর্টকাট">
        <div className="space-y-3">
          {installPrompt ? (
            <>
              <p className="text-base text-ink2">
                ইনস্টল করলে ডেস্কটপ থেকে সরাসরি খুলবে, ইন্টারনেট ছাড়াও চলবে।
              </p>
              <button
                type="button"
                onClick={() => void installApp()}
                className={`${btnCls} bg-accent text-white`}
              >
                অ্যাপ ইনস্টল করুন
              </button>
            </>
          ) : (
            <p className="text-base text-ink2">
              ব্রাউজারের ঠিকানা বারের ডান পাশে ইনস্টল আইকন থাকলে সেখান থেকে ইনস্টল
              করুন। ইনস্টল হয়ে থাকলে বা Android অ্যাপে থাকলে এই বাটন দেখাবে না।
            </p>
          )}
          <div>
            <p className="mb-1 font-bold">কিবোর্ড শর্টকাট (ল্যাপটপ)</p>
            <ul className="grid grid-cols-1 gap-1 text-base sm:grid-cols-2">
              {SHORTCUT_HELP.map((item) => (
                <li key={item.keys} className="flex items-center gap-2">
                  <kbd className="rounded bg-raised px-1.5 py-0.5 text-[13px] font-bold text-ink2">
                    {item.keys}
                  </kbd>
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        </Collapsible>
      </div>
    </div>
  );
}
