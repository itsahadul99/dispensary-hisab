import { useMemo, useState } from 'react';
import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';
import {
  BDT_NOTE_DENOMINATIONS,
  countNotesToPaisa,
  summarizeCashLedger,
  type NoteCounts,
} from '../../domain/cashLedger';
import { formatTaka } from '../../domain/money';

interface CashShellViewProps {
  onBack: () => void;
}

export function CashShellView({ onBack }: CashShellViewProps) {
  const [noteCounts, setNoteCounts] = useState<NoteCounts>({});

  const summary = useMemo(() => {
    return summarizeCashLedger([]);
  }, []);

  const countedPaisa = useMemo(
    () => countNotesToPaisa(noteCounts),
    [noteCounts],
  );

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="আজকের হিসাব"
        subtitle="ক্যাশ ড্রয়ার, খরচ, মালিকের জমা/তোলা ও দিন শেষ"
        onBack={onBack}
      />

      <PhaseBanner
        title="ধাপ ১ — নগদ হিসাব ও নোট গোনার সাহায্যকারী"
        description="ধাপ ২ ও ধাপ ৫-এ পূর্ণ ক্যাশ লেজার ও দিন শেষ সেভ যুক্ত হবে। নোট গোনার ক্যালকুলেটর এখনই ব্যবহার করা যাবে।"
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-5">
          <h3 className="text-base font-bold text-slate-900">ক্যাশ ড্রয়ার সারাংশ</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">শুরুর ক্যাশ</span>
              <span className="font-semibold tabular-nums">
                {formatTaka(summary.openingCashPaisa)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">(+) নগদ বিক্রি</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatTaka(summary.cashSalesPaisa)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">(-) সরবরাহকারী প্রদান</span>
              <span className="font-semibold text-rose-700 tabular-nums">
                {formatTaka(summary.supplierPaymentsPaisa)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">(-) দোকান খরচ</span>
              <span className="font-semibold text-rose-700 tabular-nums">
                {formatTaka(summary.shopExpensesPaisa)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold">
              <span>ড্রয়ারে থাকার কথা</span>
              <span className="text-emerald-700 tabular-nums">
                {formatTaka(summary.expectedCashPaisa)}
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600">
              দ্রুত খরচ বাটন (ধাপ ৫-এ সক্রিয় হবে):
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {['চা/নাস্তা', 'যাতায়াত', 'মোবাইল রিচার্জ', 'দোকান খরচ', 'অন্যান্য'].map(
                (label) => (
                  <span
                    key={label}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                  >
                    {label}
                  </span>
                ),
              )}
            </div>
          </div>
        </div>

        {/* Note counting helper per Section 4.1 & 11.3 */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">নোট গোনার হিসাব</h3>
            <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-base font-extrabold text-emerald-800 tabular-nums">
              মোট: {formatTaka(countedPaisa)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {BDT_NOTE_DENOMINATIONS.map((denom) => (
              <label
                key={denom}
                className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-2.5"
              >
                <span className="text-xs font-bold text-slate-700 tabular-nums">
                  {denom} ৳
                </span>
                <input
                  type="number"
                  min={0}
                  value={noteCounts[denom] ?? ''}
                  placeholder="০"
                  onChange={(e) => {
                    const val = e.target.value;
                    const parsed = val === '' ? 0 : Math.max(0, Number.parseInt(val, 10) || 0);
                    setNoteCounts((prev) => ({ ...prev, [denom]: parsed }));
                  }}
                  className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-base font-bold tabular-nums"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
