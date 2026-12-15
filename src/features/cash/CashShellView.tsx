import { useMemo, useRef, useState } from 'react';
import { ScreenHeader } from '../../components/StatusBadge';
import { addManualCashEntry, closeDay, getCashDayView } from '../../db/cashService';
import { newId } from '../../db/database';
import { useLiveData } from '../../db/useLiveData';
import {
  BDT_NOTE_DENOMINATIONS,
  CASH_DIFFERENCE_REASONS,
  QUICK_EXPENSE_LABELS,
  cashLedgerTypeLabelBangla,
  countNotesToPaisa,
  evaluateDayCloseDifference,
  type CashDifferenceReason,
  type ManualCashEntryKind,
  type NoteCounts,
} from '../../domain/cashLedger';
import { formatTaka, takaToPaisa } from '../../domain/money';

const inputCls = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base';
const labelCls = 'text-sm font-bold text-slate-700';

type EntryMode = 'shop_expense' | 'owner_gave_cash' | 'owner_took_cash' | 'opening_cash';

const ENTRY_MODES: { kind: EntryMode; label: string }[] = [
  { kind: 'shop_expense', label: 'খরচ' },
  { kind: 'owner_gave_cash', label: 'মালিক টাকা দিল' },
  { kind: 'owner_took_cash', label: 'মালিক টাকা নিল' },
  { kind: 'opening_cash', label: 'শুরুর ক্যাশ' },
];

export function CashShellView({ onBack }: { onBack: () => void }) {
  const { data: view, error } = useLiveData(() => getCashDayView(), []);
  const [entryKind, setEntryKind] = useState<EntryMode>('shop_expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const entryIdRef = useRef<string>(newId('cash'));

  const [noteCounts, setNoteCounts] = useState<NoteCounts>({});
  const [countMode, setCountMode] = useState<'notes' | 'typed'>('notes');
  const [typedCounted, setTypedCounted] = useState('');
  const [reason, setReason] = useState<CashDifferenceReason | ''>('');
  const [closing, setClosing] = useState(false);
  const closeIdRef = useRef<string>(newId('dayclose'));

  const summary = view?.summary;
  const countedPaisa = useMemo(
    () => (countMode === 'notes' ? countNotesToPaisa(noteCounts) : takaToPaisa(typedCounted || '0')),
    [countMode, noteCounts, typedCounted],
  );
  const difference = summary
    ? evaluateDayCloseDifference(summary.expectedCashPaisa, countedPaisa, reason || null)
    : null;

  async function submitEntry() {
    if (saving) return;
    setSaving(true);
    try {
      await addManualCashEntry({
        kind: entryKind as ManualCashEntryKind,
        amountPaisa: takaToPaisa(amount || '0'),
        note: note || null,
        entryId: entryIdRef.current,
      });
      entryIdRef.current = newId('cash');
      setAmount(''); setNote('');
      setMessage('ক্যাশ এন্ট্রি সেভ হয়েছে');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'সেভ হয়নি');
    } finally { setSaving(false); }
  }

  async function submitClose() {
    if (closing) return;
    setClosing(true);
    try {
      const record = await closeDay({
        countedPaisa,
        noteCounts: countMode === 'notes' ? noteCounts : undefined,
        reason: reason || null,
        closeId: closeIdRef.current,
      });
      setMessage(
        record.differencePaisa === 0
          ? 'দিন শেষ সেভ হয়েছে, টাকা মিলেছে'
          : `দিন শেষ সেভ হয়েছে, পার্থক্য ${formatTaka(record.differencePaisa)} (${record.reason ?? ''})`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'দিন শেষ করা যায়নি');
    } finally { setClosing(false); }
  }

  const summaryRows: { label: string; value: number; tone?: string }[] = summary ? [
    { label: 'শুরুর ক্যাশ', value: summary.openingCashPaisa },
    { label: '(+) নগদ বিক্রি', value: summary.cashSalesPaisa, tone: 'text-emerald-700' },
    { label: '(+) বাকি আদায়', value: summary.customerBakiPaymentsPaisa, tone: 'text-emerald-700' },
    { label: '(+) সরবরাহকারী ফেরত', value: summary.supplierCashReturnsPaisa, tone: 'text-emerald-700' },
    { label: '(+) মালিক টাকা দিল', value: summary.ownerGaveCashPaisa, tone: 'text-emerald-700' },
    { label: '(-) সরবরাহকারী প্রদান', value: summary.supplierPaymentsPaisa, tone: 'text-rose-700' },
    { label: '(-) দোকান খরচ', value: summary.shopExpensesPaisa, tone: 'text-rose-700' },
    { label: '(-) মালিক টাকা নিল', value: summary.ownerTookCashPaisa, tone: 'text-rose-700' },
    { label: '(-) ক্রেতা ফেরত', value: summary.customerRefundsPaisa, tone: 'text-rose-700' },
    { label: 'পার্থক্য সমন্বয়', value: summary.adjustmentsPaisa },
  ] : [];

  return (
    <div className="space-y-4">
      <ScreenHeader title="আজকের হিসাব" subtitle="ক্যাশ ড্রয়ার, খরচ, মালিকের জমা/তোলা ও দিন শেষ" onBack={onBack} />
      {error ? <p className="rounded-xl bg-red-50 p-3 font-bold text-red-800">{error}</p> : null}
      {message ? <p className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">{message}</p> : null}
      {!view ? <p className="rounded-2xl bg-white p-6 text-center font-bold">লোড হচ্ছে…</p> : null}

      {view && summary ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
              <h3 className="text-base font-bold text-slate-900">ক্যাশ ড্রয়ার সারাংশ ({view.businessDate})</h3>
              <div className="space-y-1.5 text-sm">
                {summaryRows.map((row) => (
                  <div key={row.label} className="flex justify-between">
                    <span className="text-slate-600">{row.label}</span>
                    <span className={`font-semibold tabular-nums ${row.tone ?? ''}`}>{formatTaka(row.value)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold">
                  <span>ড্রয়ারে থাকার কথা</span>
                  <span className="text-emerald-700 tabular-nums">{formatTaka(summary.expectedCashPaisa)}</span>
                </div>
              </div>

              <div className="mt-4 border-t pt-3">
                <div className="flex flex-wrap gap-2">
                  {ENTRY_MODES.map((mode) => (
                    <button key={mode.kind} type="button"
                      disabled={mode.kind === 'opening_cash' && view.hasOpeningCash}
                      onClick={() => setEntryKind(mode.kind)}
                      className={`min-h-11 rounded-xl px-3 font-bold disabled:opacity-40 ${entryKind === mode.kind ? 'bg-teal-700 text-white' : 'border border-slate-300 bg-white'}`}>
                      {mode.label}
                    </button>
                  ))}
                </div>
                {entryKind === 'shop_expense' ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {QUICK_EXPENSE_LABELS.map((label) => (
                      <button key={label} type="button" onClick={() => setNote(label)}
                        className={`min-h-10 rounded-lg px-2.5 text-sm font-semibold ${note === label ? 'bg-teal-100 text-teal-900' : 'border border-slate-200 bg-white text-slate-700'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className={labelCls}>টাকার পরিমাণ
                    <input type="number" min="0" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
                  </label>
                  <label className={labelCls}>নোট (ঐচ্ছিক)
                    <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
                  </label>
                </div>
                <button type="button" onClick={submitEntry} disabled={saving}
                  className="mt-3 min-h-12 rounded-xl bg-teal-700 px-5 font-extrabold text-white disabled:opacity-50">
                  এন্ট্রি সেভ করুন
                </button>
                {view.hasOpeningCash ? <p className="mt-2 text-sm text-slate-600">আজকের শুরুর ক্যাশ দেওয়া আছে।</p> : null}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">দিন শেষ — নোট গোনা</h3>
                <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-base font-extrabold text-emerald-800 tabular-nums">
                  গোনা টাকা: {formatTaka(countedPaisa)}
                </span>
              </div>
              {view.dayClose ? (
                <div className="rounded-xl bg-teal-50 p-3 font-bold text-teal-900">
                  আজকের দিন শেষ সেভ আছে: থাকার কথা {formatTaka(view.dayClose.expectedPaisa)},
                  গোনা {formatTaka(view.dayClose.countedPaisa)},
                  পার্থক্য {formatTaka(view.dayClose.differencePaisa)}
                  {view.dayClose.reason ? ` (${view.dayClose.reason})` : ''}।
                  সংশোধন হলে নতুন এন্ট্রি দিন, পুরনো রিপোর্ট বদলাবে না।
                </div>
              ) : (
                <>
                  <div className="mb-3 flex gap-2">
                    <button type="button" onClick={() => setCountMode('notes')}
                      className={`min-h-11 rounded-xl px-3 font-bold ${countMode === 'notes' ? 'bg-teal-700 text-white' : 'border border-slate-300 bg-white'}`}>নোট গুনে</button>
                    <button type="button" onClick={() => setCountMode('typed')}
                      className={`min-h-11 rounded-xl px-3 font-bold ${countMode === 'typed' ? 'bg-teal-700 text-white' : 'border border-slate-300 bg-white'}`}>সরাসরি টাকা লিখুন</button>
                  </div>
                  {countMode === 'notes' ? (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      {BDT_NOTE_DENOMINATIONS.map((denom) => (
                        <label key={denom} className="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                          <span className="text-xs font-bold text-slate-700 tabular-nums">{denom} ৳</span>
                          <input type="number" min={0} value={noteCounts[denom] ?? ''} placeholder="০"
                            onChange={(e) => {
                              const parsed = e.target.value === '' ? 0 : Math.max(0, Number.parseInt(e.target.value, 10) || 0);
                              setNoteCounts((prev) => ({ ...prev, [denom]: parsed }));
                            }}
                            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-base font-bold tabular-nums" />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <label className={labelCls}>গোনা মোট টাকা
                      <input type="number" min="0" inputMode="decimal" className={inputCls} value={typedCounted} onChange={(e) => setTypedCounted(e.target.value)} placeholder="0" />
                    </label>
                  )}
                  {difference ? (
                    <p className={`mt-3 font-extrabold ${difference.differencePaisa === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      পার্থক্য: {formatTaka(difference.differencePaisa)}
                      {difference.differencePaisa !== 0 ? ' — কারণ নির্বাচন করুন' : ' — টাকা মিলেছে'}
                    </p>
                  ) : null}
                  {difference?.requiresReason ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {CASH_DIFFERENCE_REASONS.map((r) => (
                        <button key={r} type="button" onClick={() => setReason(r)}
                          className={`min-h-11 rounded-xl px-3 font-bold ${reason === r ? 'bg-rose-700 text-white' : 'border border-slate-300 bg-white'}`}>
                          {r}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <button type="button" onClick={submitClose} disabled={closing || (difference ? !difference.valid : true)}
                    className="mt-4 min-h-12 rounded-xl bg-slate-900 px-5 font-extrabold text-white disabled:opacity-50">
                    দিন শেষ সেভ করুন
                  </button>
                  <p className="mt-2 text-sm text-slate-600">গোনা টাকা আগামী দিনের শুরুর ক্যাশ হবে।</p>
                </>
              )}

              {view.recentDayCloses.length > 0 ? (
                <div className="mt-4 border-t pt-3">
                  <h4 className="font-extrabold">আগের দিন শেষ রিপোর্ট</h4>
                  <div className="mt-2 space-y-1.5 text-sm">
                    {view.recentDayCloses.map((close) => (
                      <div key={close.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                        <span className="font-bold tabular-nums">{close.businessDate}</span>
                        <span className="tabular-nums">গোনা {formatTaka(close.countedPaisa)}</span>
                        <span className={`font-bold tabular-nums ${close.differencePaisa === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          পার্থক্য {formatTaka(close.differencePaisa)}{close.reason ? ` (${close.reason})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-base font-bold text-slate-900">আজকের ক্যাশ লেজার</h3>
            {view.events.length === 0 ? (
              <p className="mt-2 font-bold text-slate-600">আজ কোনো ক্যাশ এন্ট্রি নাই</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {view.events.map((event) => (
                  <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="font-bold">{cashLedgerTypeLabelBangla(event.type)}{event.note ? <span className="font-semibold text-slate-600"> — {event.note}</span> : null}</span>
                    <span className={`font-extrabold tabular-nums ${event.amountPaisa >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {event.amountPaisa >= 0 ? '+' : '-'}{formatTaka(Math.abs(event.amountPaisa))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
