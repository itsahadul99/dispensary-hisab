import { useEffect, useMemo, useRef, useState } from "react";
import { Collapsible } from "../../ui/Collapsible";
import { confirmDialog } from "../../ui/dialogs";
import { confirmCashGate } from "../../ui/cashGate";
import { toast } from "../../ui/toast";
import { BackupNudge } from "../../components/BackupNudge";
import { ScreenHeader } from "../../components/StatusBadge";
import {
  addManualCashEntry,
  closeDay,
  correctOpeningCash,
  getCashDayView,
  listVoidedManualEntryIds,
  voidManualCashEntry,
} from "../../db/cashService";
import { newId } from "../../db/database";
import { useLiveData } from "../../db/useLiveData";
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
} from "../../domain/cashLedger";
import { formatTaka, takaToPaisa } from "../../domain/money";
import { postCloseSummary } from "../../domain/onboarding";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg";
const labelCls = "text-base font-bold text-ink2";

type EntryMode =
  "shop_expense" | "owner_gave_cash" | "owner_took_cash" | "opening_cash";

const ENTRY_MODES: { kind: EntryMode; label: string }[] = [
  { kind: "shop_expense", label: "খরচ" },
  { kind: "owner_gave_cash", label: "মালিক টাকা দিল" },
  { kind: "owner_took_cash", label: "মালিক টাকা নিল" },
  { kind: "opening_cash", label: "শুরুর ক্যাশ" },
];

export function CashShellView({ onBack }: { onBack: () => void }) {
  const { data, error } = useLiveData(async () => {
    const [view, voidedIds] = await Promise.all([
      getCashDayView(),
      listVoidedManualEntryIds(),
    ]);
    return { view, voidedIds };
  }, []);
  const view = data?.view;
  const voidedIds = data?.voidedIds ?? new Set<string>();
  const [entryKind, setEntryKind] = useState<EntryMode>("shop_expense");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const entryIdRef = useRef<string>(newId("cash"));

  // Note counts survive navigating away and back (same tab/session), so a
  // half-counted drawer is never lost by checking another screen.
  const [noteCounts, setNoteCounts] = useState<NoteCounts>(() => {
    try {
      const raw = sessionStorage.getItem("dayCloseNoteCounts");
      return raw ? (JSON.parse(raw) as NoteCounts) : {};
    } catch {
      return {};
    }
  });
  const [countMode, setCountMode] = useState<"notes" | "typed">(
    () =>
      (sessionStorage.getItem("dayCloseCountMode") as "notes" | "typed") ||
      "notes",
  );
  const [typedCounted, setTypedCounted] = useState(
    () => sessionStorage.getItem("dayCloseTypedCounted") ?? "",
  );
  const [reason, setReason] = useState<CashDifferenceReason | "">(
    () =>
      (sessionStorage.getItem("dayCloseReason") as CashDifferenceReason) ||
      "",
  );
  useEffect(() => {
    try {
      sessionStorage.setItem("dayCloseNoteCounts", JSON.stringify(noteCounts));
      sessionStorage.setItem("dayCloseCountMode", countMode);
      sessionStorage.setItem("dayCloseTypedCounted", typedCounted);
      sessionStorage.setItem("dayCloseReason", reason);
    } catch {
      // Session storage unavailable: counts simply stay in memory.
    }
  }, [noteCounts, countMode, typedCounted, reason]);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (message) toast(message, message.includes("সেভ হয়নি") ? "error" : "success");
  }, [message]);
  useEffect(() => {
    if (error) toast(error, "error");
  }, [error]);
  const closeIdRef = useRef<string>(newId("dayclose"));

  const summary = view?.summary;
  const countedPaisa = useMemo(
    () =>
      countMode === "notes"
        ? countNotesToPaisa(noteCounts)
        : takaToPaisa(typedCounted || "0"),
    [countMode, noteCounts, typedCounted],
  );
  const difference = summary
    ? evaluateDayCloseDifference(
        summary.expectedCashPaisa,
        countedPaisa,
        reason || null,
      )
    : null;

  async function submitEntry() {
    if (saving) return;
    // Correcting today's opening cash is allowed (audited adjustment),
    // never silently: confirm old → new first.
    if (entryKind === "opening_cash" && view?.hasOpeningCash) {
      const downDelta = Math.max(
        0,
        (summary?.openingCashPaisa ?? 0) - takaToPaisa(amount || "0"),
      );
      if (!(await confirmCashGate({ cashOutPaisa: downDelta }))) return;
      const ok = await confirmDialog({
        title: "শুরুর ক্যাশ সংশোধন করবেন?",
        message: `আগের শুরুর ক্যাশ ${formatTaka(summary?.openingCashPaisa ?? 0)}, নতুন হবে ${formatTaka(takaToPaisa(amount || "0"))}। পার্থক্যটা সমন্বয় এন্ট্রি হিসেবে থাকবে।`,
        confirmLabel: "হ্যাঁ, সংশোধন করুন",
        cancelLabel: "না",
      });
      if (!ok) return;
      setSaving(true);
      try {
        await correctOpeningCash(takaToPaisa(amount || "0"));
        setAmount("");
        setNote("");
        setMessage("শুরুর ক্যাশ সংশোধন হয়েছে");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "সেভ হয়নি");
      } finally {
        setSaving(false);
      }
      return;
    }
    const amountPaisa = takaToPaisa(amount || "0");
    const cashOut =
      entryKind === "shop_expense" || entryKind === "owner_took_cash"
        ? amountPaisa
        : 0;
    if (!(await confirmCashGate({ cashOutPaisa: cashOut }))) return;
    setSaving(true);
    try {
      await addManualCashEntry({
        kind: entryKind as ManualCashEntryKind,
        amountPaisa,
        note: note || null,
        entryId: entryIdRef.current,
      });
      entryIdRef.current = newId("cash");
      setAmount("");
      setNote("");
      setMessage("ক্যাশ এন্ট্রি সেভ হয়েছে");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "সেভ হয়নি");
    } finally {
      setSaving(false);
    }
  }

  async function submitClose() {
    if (closing) return;
    setClosing(true);
    try {
      const record = await closeDay({
        countedPaisa,
        noteCounts: countMode === "notes" ? noteCounts : undefined,
        reason: reason || null,
        closeId: closeIdRef.current,
      });
      setNoteCounts({});
      setTypedCounted("");
      setReason("");
      setMessage(
        record.differencePaisa === 0
          ? "দিন শেষ সেভ হয়েছে, টাকা মিলেছে"
          : `দিন শেষ সেভ হয়েছে, পার্থক্য ${formatTaka(record.differencePaisa)} (${record.reason ?? ""})`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "দিন শেষ করা যায়নি");
    } finally {
      setClosing(false);
    }
  }

  const summaryRows: { label: string; value: number; tone?: string }[] = summary
    ? [
        { label: "শুরুর ক্যাশ", value: summary.openingCashPaisa },
        {
          label: "(+) নগদ বিক্রি",
          value: summary.cashSalesPaisa,
          tone: "text-accentdark",
        },
        {
          label: "(+) বাকি আদায়",
          value: summary.customerBakiPaymentsPaisa,
          tone: "text-accentdark",
        },
        {
          label: "(+) সরবরাহকারী ফেরত",
          value: summary.supplierCashReturnsPaisa,
          tone: "text-accentdark",
        },
        {
          label: "(+) মালিক টাকা দিল",
          value: summary.ownerGaveCashPaisa,
          tone: "text-accentdark",
        },
        {
          label: "(-) সরবরাহকারী প্রদান",
          value: summary.supplierPaymentsPaisa,
          tone: "text-dangerink",
        },
        {
          label: "(-) দোকান খরচ",
          value: summary.shopExpensesPaisa,
          tone: "text-dangerink",
        },
        {
          label: "(-) মালিক টাকা নিল",
          value: summary.ownerTookCashPaisa,
          tone: "text-dangerink",
        },
        {
          label: "(-) ক্রেতা ফেরত",
          value: summary.customerRefundsPaisa,
          tone: "text-dangerink",
        },
        { label: "পার্থক্য সমন্বয়", value: summary.adjustmentsPaisa },
      ]
    : [];

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="আজকের হিসাব"
        subtitle="ক্যাশ ড্রয়ার, খরচ, মালিকের জমা/তোলা ও দিন শেষ"
        onBack={onBack}
      />
      <BackupNudge />
      {!view ? (
        <p className="rounded-2xl bg-card p-6 text-center font-bold">
          লোড হচ্ছে…
        </p>
      ) : null}

      {view && summary ? (
        <>
          <section className="rounded-2xl border-2 border-accent bg-accentsoft p-4">
            <p className="text-lg font-semibold text-accentdark">
              ড্রয়ারে এখন থাকার কথা
            </p>
            <p className="text-5xl font-bold text-accentdark tabular-nums">
              {formatTaka(summary.expectedCashPaisa)}
            </p>
            <p className="mt-1 text-base text-ink2">
              {view.dayClose
                ? "আজকের দিন শেষ হয়েছে ✓"
                : "দিন শেষে নিচে নোট গুনে মিলিয়ে নিন"}
            </p>
          </section>
          {summary.expectedCashPaisa < 0 ? (
            <div className="rounded-2xl border-2 border-dangerink bg-dangerbg p-4">
              <p className="text-lg font-bold text-dangerink">
                {view.hasOpeningCash
                  ? "ড্রয়ারে টাকা ঋণাত্মক দেখাচ্ছে — ড্রয়ারে থাকা টাকার চেয়ে বেশি পরিশোধ/খরচ এন্ট্রি হয়েছে, বা কোনো এন্ট্রি বাদ পড়েছে।"
                  : "ড্রয়ারে টাকা ঋণাত্মক দেখাচ্ছে — আজকের শুরুর ক্যাশ দেওয়া হয়নি।"}
              </p>
              {!view.hasOpeningCash ? (
                <button
                  type="button"
                  onClick={() => setEntryKind("opening_cash")}
                  className="mt-2 min-h-12 rounded-xl bg-dangerink px-4 font-bold text-white"
                >
                  শুরুর ক্যাশ দিন
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section className="space-y-2 rounded-2xl border border-line bg-card p-4 lg:col-span-5">
              <h3 className="text-base font-bold text-ink">
                ক্যাশ ড্রয়ার সারাংশ ({view.businessDate})
              </h3>
              <div className="space-y-1.5 text-base">
                {summaryRows
                  .filter((row) => row.value !== 0 || row.label === "শুরুর ক্যাশ")
                  .map((row) => (
                  <div key={row.label} className="flex justify-between">
                    <span className="text-ink2">{row.label}</span>
                    <span
                      className={`font-semibold tabular-nums ${row.tone ?? ""}`}
                    >
                      {formatTaka(row.value)}
                    </span>
                  </div>
                ))}
                {summaryRows.every((r) => r.value === 0) ? (
                  <p className="text-base text-ink2">আজ এখনো কোনো লেনদেন নাই।</p>
                ) : null}
                <div className="flex justify-between border-t border-line pt-2 text-base font-bold">
                  <span>ড্রয়ারে থাকার কথা</span>
                  <span className="text-accentdark tabular-nums">
                    {formatTaka(summary.expectedCashPaisa)}
                  </span>
                </div>
              </div>

              <div className="mt-4 border-t pt-3">
                <div className="flex flex-wrap gap-2">
                  {ENTRY_MODES.map((mode) => (
                    <button
                      key={mode.kind}
                      type="button"
                      onClick={() => setEntryKind(mode.kind)}
                      className={`min-h-12 rounded-xl px-3 font-bold disabled:opacity-40 ${entryKind === mode.kind ? "bg-accent text-white" : "border border-line bg-card"}`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                {entryKind === "shop_expense" ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {QUICK_EXPENSE_LABELS.map((label) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setNote(label)}
                        className={`min-h-12 rounded-lg px-2.5 text-base font-semibold ${note === label ? "bg-accentsoft text-accentdark" : "border border-line bg-card text-ink2"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className={labelCls}>
                    টাকার পরিমাণ
                    <input
                      type="number"
                      min="0"
                      inputMode="decimal"
                      className={inputCls}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0"
                    />
                  </label>
                  <label className={labelCls}>
                    নোট (ঐচ্ছিক)
                    <input
                      className={inputCls}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={submitEntry}
                  disabled={saving}
                  className="mt-3 min-h-12 rounded-xl bg-accent px-5 font-bold text-white disabled:opacity-50"
                >
                  এন্ট্রি সেভ করুন
                </button>
                {view.hasOpeningCash ? (
                  <p className="mt-2 text-base text-ink2">
                    আজকের শুরুর ক্যাশ দেওয়া আছে (
                    {formatTaka(summary.openingCashPaisa)})। ভুল হলে "শুরুর
                    ক্যাশ" বেছে নতুন পরিমাণ দিয়ে সংশোধন করুন।
                  </p>
                ) : (
                  <p className="mt-2 text-base font-bold text-warnink">
                    আজকের শুরুর ক্যাশ এখনো দেওয়া হয়নি।
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-line bg-card p-4 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-ink">
                  দিন শেষ — নোট গোনা
                </h3>
                <span className="rounded-xl bg-accentsoft px-3 py-1.5 text-base font-bold text-accentdark tabular-nums">
                  গোনা টাকা: {formatTaka(countedPaisa)}
                </span>
              </div>
              {view.dayClose ? (
                <div className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">
                  আজকের দিন শেষ সেভ আছে: বন্ধ করা হয়েছিল{" "}
                  {formatTaka(view.dayClose.expectedPaisa)} থাকার কথা ধরে,
                  গোনা {formatTaka(view.dayClose.countedPaisa)}, পার্থক্য{" "}
                  {formatTaka(view.dayClose.differencePaisa)}
                  {view.dayClose.reason ? ` (${view.dayClose.reason})` : ""}।
                  {(() => {
                    const post = postCloseSummary({
                      closedExpectedPaisa: view.dayClose.countedPaisa,
                      currentExpectedPaisa: summary.expectedCashPaisa,
                    });
                    return post.diverged ? (
                      <span className="mt-1 block text-warnink">
                        বন্ধের পরে এন্ট্রি হয়েছে{" "}
                        {formatTaka(post.laterEntriesPaisa)} — এখন ড্রয়ারে
                        থাকার কথা {formatTaka(summary.expectedCashPaisa)}।
                        বন্ধের রিপোর্ট বদলায়নি।
                      </span>
                    ) : null;
                  })()}
                </div>
              ) : (
                <>
                  <div className="mb-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCountMode("notes")}
                      className={`min-h-12 rounded-xl px-3 font-bold ${countMode === "notes" ? "bg-accent text-white" : "border border-line bg-card"}`}
                    >
                      নোট গুনে
                    </button>
                    <button
                      type="button"
                      onClick={() => setCountMode("typed")}
                      className={`min-h-12 rounded-xl px-3 font-bold ${countMode === "typed" ? "bg-accent text-white" : "border border-line bg-card"}`}
                    >
                      সরাসরি টাকা লিখুন
                    </button>
                  </div>
                  {countMode === "notes" ? (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      {BDT_NOTE_DENOMINATIONS.map((denom) => (
                        <label
                          key={denom}
                          className="flex flex-col rounded-xl border border-line bg-raised p-2.5"
                        >
                          <span className="text-base font-bold text-ink2 tabular-nums">
                            {denom} ৳
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={noteCounts[denom] ?? ""}
                            placeholder="০"
                            onChange={(e) => {
                              const parsed =
                                e.target.value === ""
                                  ? 0
                                  : Math.max(
                                      0,
                                      Number.parseInt(e.target.value, 10) || 0,
                                    );
                              setNoteCounts((prev) => ({
                                ...prev,
                                [denom]: parsed,
                              }));
                            }}
                            className="mt-1 min-h-12 w-full rounded-lg border border-line bg-card px-2 text-base font-bold tabular-nums"
                          />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <label className={labelCls}>
                      গোনা মোট টাকা
                      <input
                        type="number"
                        min="0"
                        inputMode="decimal"
                        className={inputCls}
                        value={typedCounted}
                        onChange={(e) => setTypedCounted(e.target.value)}
                        placeholder="0"
                      />
                    </label>
                  )}
                  {difference ? (
                    <p
                      className={`mt-3 font-bold ${difference.differencePaisa === 0 ? "text-accentdark" : "text-dangerink"}`}
                    >
                      পার্থক্য: {formatTaka(difference.differencePaisa)}
                      {difference.differencePaisa !== 0
                        ? " — কারণ নির্বাচন করুন"
                        : " — টাকা মিলেছে"}
                    </p>
                  ) : null}
                  {difference?.requiresReason ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {CASH_DIFFERENCE_REASONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setReason(r)}
                          className={`min-h-12 rounded-xl px-3 font-bold ${reason === r ? "bg-rose-700 text-white" : "border border-line bg-card"}`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={submitClose}
                    disabled={
                      closing || (difference ? !difference.valid : true)
                    }
                    className="mt-4 min-h-12 rounded-xl bg-ink px-5 font-bold text-white disabled:opacity-50"
                  >
                    দিন শেষ সেভ করুন
                  </button>
                  <p className="mt-2 text-base text-ink2">
                    গোনা টাকা আগামী দিনের শুরুর ক্যাশ হবে।
                  </p>
                </>
              )}

              {view.recentDayCloses.length > 0 ? (
                <div className="mt-4 border-t pt-3">
                  <h4 className="font-bold">আগের দিন শেষ রিপোর্ট</h4>
                  <div className="mt-2 space-y-1.5 text-base">
                    {view.recentDayCloses.map((close) => (
                      <div
                        key={close.id}
                        className="flex flex-wrap justify-between gap-2 rounded-lg bg-raised px-3 py-2"
                      >
                        <span className="font-bold tabular-nums">
                          {close.businessDate}
                        </span>
                        <span className="tabular-nums">
                          গোনা {formatTaka(close.countedPaisa)}
                        </span>
                        <span
                          className={`font-bold tabular-nums ${close.differencePaisa === 0 ? "text-accentdark" : "text-dangerink"}`}
                        >
                          পার্থক্য {formatTaka(close.differencePaisa)}
                          {close.reason ? ` (${close.reason})` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          <Collapsible
            title="আজকের ক্যাশ লেজার"
            summary={`${view.events.length}টি এন্ট্রি`}
          >
            <p className="text-base font-semibold text-ink2">
              হাতে লেখা খরচ/মালিকের টাকা ভুল হলে বাতিল করা যায়। বিক্রি ও
              সরবরাহকারী পরিশোধ নিজের স্ক্রিন থেকে ঠিক হয়।
            </p>
            {view.events.length === 0 ? (
              <p className="mt-2 font-bold text-ink2">আজ কোনো ক্যাশ এন্ট্রি নাই</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {view.events.map((event) => (
                  <div
                    key={event.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised px-3 py-2 text-base"
                  >
                    <span className="font-bold">
                      {cashLedgerTypeLabelBangla(event.type)}
                      {event.note ? (
                        <span className="font-semibold text-ink2">
                          {" "}
                          — {event.note}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-2">
                      <span
                        className={`font-bold tabular-nums ${event.amountPaisa >= 0 ? "text-accentdark" : "text-dangerink"}`}
                      >
                        {event.amountPaisa >= 0 ? "+" : "-"}
                        {formatTaka(Math.abs(event.amountPaisa))}
                      </span>
                      {event.referenceType === "manual_cash" &&
                      !voidedIds.has(event.id) ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: "ভুল এন্ট্রি বাতিল করবেন?",
                              message: `${cashLedgerTypeLabelBangla(event.type)} ${formatTaka(Math.abs(event.amountPaisa))}`,
                              confirmLabel: "বাতিল করুন",
                              cancelLabel: "না",
                              tone: "danger",
                            });
                            if (
                              ok &&
                              (await confirmCashGate({
                                cashOutPaisa: Math.max(0, event.amountPaisa),
                              }))
                            )
                              await voidManualCashEntry(event.id).catch(() => {});
                          }}
                          className="min-h-12 rounded-xl border border-line bg-card px-3 font-bold text-dangerink"
                        >
                          ভুল এন্ট্রি বাতিল
                        </button>
                      ) : null}
                      {voidedIds.has(event.id) ? (
                        <span className="font-bold text-ink3">বাতিল করা</span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Collapsible>
        </>
      ) : null}
    </div>
  );
}
