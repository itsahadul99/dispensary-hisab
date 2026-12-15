import { useEffect, useRef, useState } from 'react';
import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';
import { SHORTCUT_HELP } from '../../app/shortcuts';
import {
  downloadTextFile,
  exportBackupJson,
  readAllTables,
  restoreBackup,
} from '../../db/backupService';
import { deleteDemoData } from '../../db/seed';
import { getHomeCounts } from '../../db/repositories';
import { useLiveData } from '../../db/useLiveData';
import {
  BackupError,
  parseBackup,
  previewBackup,
  purchasesCsv,
  salesCsv,
  stockCsv,
  supplierDueCsv,
  type BackupFile,
} from '../../sync/exportImport';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const btnCls =
  'min-h-12 rounded-xl px-5 font-extrabold transition active:scale-[0.98] disabled:opacity-40';
const cardCls = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4';

export function SettingsShellView({ onBack }: { onBack: () => void }) {
  const [message, setMessage] = useState('');
  const [errorText, setErrorText] = useState('');
  const [pendingRestore, setPendingRestore] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: counts } = useLiveData(() => getHomeCounts());

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  function fail(error: unknown, fallback: string) {
    setErrorText(
      error instanceof BackupError || error instanceof Error
        ? error.message
        : fallback,
    );
  }

  async function removeDemo() {
    if (!window.confirm('Demo ওষুধ ও Demo স্টক মুছে যাবে। আপনার নিজের যোগ করা ডাটা থাকবে।')) return;
    await deleteDemoData();
    setMessage('Demo ডাটা মুছে গেছে');
  }

  async function exportJson() {
    setBusy(true); setErrorText('');
    try {
      const { filename, json } = await exportBackupJson();
      downloadTextFile(filename, json, 'application/json');
      setMessage(
        'ব্যাকআপ ফাইল ডাউনলোড হয়েছে। সাবধান: যার কাছে এই ফাইল থাকবে, সে দোকানের সব হিসাব দেখতে পারবে।',
      );
    } catch (error) {
      fail(error, 'ব্যাকআপ তৈরি হয়নি');
    } finally { setBusy(false); }
  }

  async function exportCsv(kind: 'stock' | 'sales' | 'purchases' | 'due') {
    setBusy(true); setErrorText('');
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
      downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
      setMessage(`${filename} ডাউনলোড হয়েছে`);
    } catch (error) {
      fail(error, 'CSV তৈরি হয়নি');
    } finally { setBusy(false); }
  }

  async function onRestoreFile(file: File) {
    setErrorText(''); setMessage('');
    try {
      const backup = parseBackup(await file.text());
      setPendingRestore(backup);
    } catch (error) {
      setPendingRestore(null);
      fail(error, 'ব্যাকআপ ফাইল পড়া যায়নি — বর্তমান ডাটা আগের মতোই আছে');
    }
  }

  async function confirmRestore() {
    if (!pendingRestore) return;
    setBusy(true); setErrorText('');
    try {
      await restoreBackup(pendingRestore);
      setPendingRestore(null);
      setMessage(
        'রিস্টোর হয়ে গেছে ✅ রিস্টোরের আগের ডাটার একটি স্ন্যাপশট অ্যাপের ভিতরে রাখা আছে।',
      );
    } catch (error) {
      fail(error, 'রিস্টোর হয়নি — বর্তমান ডাটা আগের মতোই আছে');
    } finally { setBusy(false); }
  }

  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstallPrompt(null);
  }

  const preview = pendingRestore ? previewBackup(pendingRestore) : null;

  return (
    <div className="space-y-4">
      <ScreenHeader title="সেটিংস ও ব্যাকআপ" subtitle="অফলাইন ডাটা, ব্যাকআপ/রিস্টোর, Demo ডাটা" onBack={onBack} />
      <PhaseBanner
        title="ধাপ ৬: ল্যাপটপ + Android প্যাকেজিং"
        description="ল্যাপটপে অ্যাপ ইনস্টল (PWA) করা যাবে, কিবোর্ড শর্টকাট চলবে, আর পুরো ডাটার ব্যাকআপ ফাইল নিয়ে অন্য ফোন/ল্যাপটপে রিস্টোর করা যাবে। ডাটা এই ডিভাইসেই থাকে।"
      />
      {message ? <p className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">{message}</p> : null}
      {errorText ? <p className="rounded-xl bg-red-50 p-3 font-bold text-red-800">{errorText}</p> : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className={cardCls}>
          <h3 className="text-lg font-extrabold">ব্যাকআপ নিন</h3>
          <p className="text-sm text-slate-600">
            ফোন হারিয়ে গেলে বা নতুন ল্যাপটপে গেলে এই ফাইল দিয়ে সব ফিরে পাবেন।
            সাবধান: যার কাছে ব্যাকআপ ফাইল থাকবে, সে দোকানের সব হিসাব দেখতে পারবে।
          </p>
          <button type="button" disabled={busy} onClick={() => void exportJson()}
            className={`${btnCls} bg-teal-700 text-white`}>
            পুরো ব্যাকআপ ডাউনলোড (JSON)
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void exportCsv('stock')}
              className={`${btnCls} border border-slate-300 bg-white`}>স্টক CSV</button>
            <button type="button" disabled={busy} onClick={() => void exportCsv('sales')}
              className={`${btnCls} border border-slate-300 bg-white`}>বিক্রি CSV</button>
            <button type="button" disabled={busy} onClick={() => void exportCsv('purchases')}
              className={`${btnCls} border border-slate-300 bg-white`}>কেনা CSV</button>
            <button type="button" disabled={busy} onClick={() => void exportCsv('due')}
              className={`${btnCls} border border-slate-300 bg-white`}>সরবরাহকারী বাকি CSV</button>
          </div>
        </section>

        <section className={cardCls}>
          <h3 className="text-lg font-extrabold">ব্যাকআপ থেকে রিস্টোর</h3>
          <p className="text-sm text-slate-600">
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
              e.target.value = '';
              if (file) void onRestoreFile(file);
            }}
          />
          <button type="button" disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={`${btnCls} border-2 border-amber-600 bg-white text-amber-800`}>
            ব্যাকআপ ফাইল বেছে নিন
          </button>
          {preview ? (
            <div className="space-y-2 rounded-xl bg-amber-50 p-3">
              <p className="font-extrabold text-amber-900">রিস্টোরের আগে দেখে নিন</p>
              <p className="text-sm font-semibold text-amber-900">
                ব্যাকআপের তারিখ: {preview.exportedAt
                  ? new Date(preview.exportedAt).toLocaleString('bn-BD')
                  : 'জানা নাই'}
                <br />
                ওষুধ {preview.productCount}টি • বিক্রি {preview.saleCount}টি •
                কেনা {preview.purchaseCount}টি • সরবরাহকারী {preview.supplierCount}জন
              </p>
              <p className="text-sm font-bold text-red-800">
                সাবধান: বর্তমান ডাটা মুছে এই ব্যাকআপের ডাটা বসবে।
              </p>
              <div className="flex gap-2">
                <button type="button" disabled={busy}
                  onClick={() => void confirmRestore()}
                  className={`${btnCls} bg-red-700 text-white`}>
                  হ্যাঁ, রিস্টোর করুন
                </button>
                <button type="button" disabled={busy}
                  onClick={() => setPendingRestore(null)}
                  className={`${btnCls} border border-slate-300 bg-white`}>
                  বাতিল
                </button>
              </div>
            </div>
          ) : null}
        </section>

        <section className={cardCls}>
          <h3 className="text-lg font-extrabold">ল্যাপটপে অ্যাপ ইনস্টল</h3>
          {installPrompt ? (
            <>
              <p className="text-sm text-slate-600">
                ইনস্টল করলে ডেস্কটপ থেকে সরাসরি খুলবে, ইন্টারনেট ছাড়াও চলবে।
              </p>
              <button type="button" onClick={() => void installApp()}
                className={`${btnCls} bg-teal-700 text-white`}>
                অ্যাপ ইনস্টল করুন
              </button>
            </>
          ) : (
            <p className="text-sm text-slate-600">
              ব্রাউজারের ঠিকানা বারের ডান পাশে ইনস্টল আইকন থাকলে সেখান থেকে
              ইনস্টল করুন। ইনস্টল হয়ে থাকলে বা Android অ্যাপে থাকলে এই বাটন
              দেখাবে না।
            </p>
          )}
          <div>
            <p className="mb-1 font-bold">কিবোর্ড শর্টকাট (ল্যাপটপ)</p>
            <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
              {SHORTCUT_HELP.map((item) => (
                <li key={item.keys} className="flex items-center gap-2">
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">
                    {item.keys}
                  </kbd>
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={cardCls}>
          <h3 className="text-lg font-extrabold">ডাটা</h3>
          <p className="font-bold">
            ওষুধ: {counts?.productCount ?? 0} টি • স্টক কম: {counts?.lowStockCount ?? 0} টি •
            মেয়াদ সতর্কতা: {counts?.nearExpiryCount ?? 0} টি
          </p>
          <button type="button" onClick={() => void removeDemo()}
            className={`${btnCls} bg-red-700 text-white`}>
            Demo ডাটা মুছুন
          </button>
        </section>
      </div>
    </div>
  );
}
