import { Collapsible } from "../../ui/Collapsible";
import { confirmDialog } from "../../ui/dialogs";
import { ModalPortal } from "../../ui/ModalPortal";
import { confirmCashGate } from "../../ui/cashGate";
import { useEscape } from "../../ui/useEscape";
import { supplierTotals } from "../../domain/purchasePlan";
import { planSupplierReturn } from "../../domain/supplierReturn";
import { EmptyState } from "../../ui/EmptyState";
import { toast } from "../../ui/toast";
import { dateLocale } from "../../i18n";
import { tr } from "../../i18n";
import { useEffect, useState } from "react";
import { ScreenHeader } from "../../components/StatusBadge";
import { newId } from "../../db/database";
import {
  addSupplierWithDetails,
  editSupplier,
  listSupplierBalances,
  listReturnableBatches,
  listSupplierHistory,
  recordSupplierPayment,
  recordSupplierReturn,
} from "../../db/purchaseService";
import { paisaToTakaString } from "../../domain/money";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka, takaToPaisa } from "../../domain/money";
import {
  RETURN_REASON_LABELS,
  type SupplierReturnReason,
  type SupplierReturnSettlement,
} from "../../domain/supplierReturn";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold tabular-nums";

function parseTaka(text: string): number {
  try {
    return Math.max(0, takaToPaisa(text || "0"));
  } catch {
    return 0;
  }
}

export function SuppliersShellView({ onBack }: { onBack: () => void }) {
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newOpeningDue, setNewOpeningDue] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editOpeningDue, setEditOpeningDue] = useState("");
  const [payAmounts, setPayAmounts] = useState<Record<string, string>>({});
  const [payNotes, setPayNotes] = useState<Record<string, string>>({});
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    if (message) toast(message, "success");
  }, [message]);
  useEffect(() => {
    if (errorText) toast(errorText, "error");
  }, [errorText]);
  const [paymentAttemptIds, setPaymentAttemptIds] = useState<
    Record<string, string>
  >({});
  const [returnFor, setReturnFor] = useState<string | null>(null);
  const [returnBatchId, setReturnBatchId] = useState("");
  const [returnQty, setReturnQty] = useState("");
  const [returnUnit, setReturnUnit] = useState<"piece" | "strip">("strip");
  const [returnSettlement, setReturnSettlement] =
    useState<SupplierReturnSettlement>("due_reduction");
  const [returnReason, setReturnReason] = useState<SupplierReturnReason | "">(
    "",
  );
  const [returnAttemptId, setReturnAttemptId] = useState(() =>
    newId("supplier-return"),
  );
  const [memoFull, setMemoFull] = useState<string | null>(null);
  useEscape(memoFull !== null, () => setMemoFull(null));

  const { data: balances } = useLiveData(() => listSupplierBalances());
  const { data: history } = useLiveData(
    () => (historyFor ? listSupplierHistory(historyFor) : Promise.resolve([])),
    [historyFor],
  );

  const { data: returnable } = useLiveData(
    () => (returnFor ? listReturnableBatches(returnFor) : Promise.resolve([])),
    [returnFor],
  );
  const rows = balances ?? [];
  const totals = supplierTotals(rows);
  const totalDuePaisa = totals.grossDuePaisa;

  async function handleAddSupplier() {
    if (!newName.trim()) return;
    try {
      await addSupplierWithDetails({
        name: newName,
        phone: newPhone,
        company: "",
        openingDuePaisa: parseTaka(newOpeningDue),
      });
      setMessage("সরবরাহকারী যোগ হয়েছে");
      setNewName("");
      setNewPhone("");
      setNewOpeningDue("");
      setErrorText("");
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "যোগ হয়নি");
    }
  }

  async function handlePay(
    supplierId: string,
    supplierName: string,
    balancePaisa: number,
  ) {
    const amountPaisa = parseTaka(payAmounts[supplierId] ?? "");
    if (amountPaisa <= 0) {
      setErrorText("টাকার পরিমাণ দিন");
      return;
    }
    if (savingId) return;
    if (
      !(await confirmCashGate({
        cashOutPaisa: amountPaisa,
        billPaisa: balancePaisa,
        paidTotalPaisa: amountPaisa,
      }))
    )
      return;
    setSavingId(supplierId);
    setErrorText("");
    try {
      const paymentId =
        paymentAttemptIds[supplierId] ?? newId("supplier-payment");
      const result = await recordSupplierPayment({
        paymentId,
        supplierId,
        amountPaisa,
        note: payNotes[supplierId] || null,
      });
      setMessage(
        tr(`${supplierName} কে ${formatTaka(amountPaisa)} দেওয়া হয়েছে `) +
          (result.balanceAfterPaisa > 0
            ? tr(`বাকি এখন ${formatTaka(result.balanceAfterPaisa)}`)
            : result.balanceAfterPaisa < 0
              ? tr(`অগ্রিম এখন ${formatTaka(-result.balanceAfterPaisa)}`)
              : tr("বাকি শেষ")),
      );
      setPayAmounts((prev) => ({ ...prev, [supplierId]: "" }));
      setPayNotes((prev) => ({ ...prev, [supplierId]: "" }));
      setPaymentAttemptIds((prev) => ({
        ...prev,
        [supplierId]: newId("supplier-payment"),
      }));
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "পরিশোধ সেভ হয়নি");
    } finally {
      setSavingId(null);
    }
  }

  async function handleReturn(supplierId: string, supplierName: string) {
    const entry = (returnable ?? []).find((r) => r.batch.id === returnBatchId);
    if (!entry) { setErrorText("কোন ওষুধ ফেরত দেবেন বাছুন"); return; }
    const qty = Number.parseInt(returnQty || "0", 10);
    const baseQty = returnUnit === "strip" ? qty * entry.piecesPerStrip : qty;
    if (!Number.isFinite(baseQty) || baseQty <= 0) { setErrorText("ফেরতের পরিমাণ দিন"); return; }
    if (!returnReason) { setErrorText("ফেরতের কারণ বাছুন"); return; }
    if (savingId) return;
    const planned = planSupplierReturn(entry.batch, baseQty, returnSettlement);
    if (!planned.ok) { setErrorText(planned.messageBangla); return; }
    if (!(await confirmCashGate({}))) return;
    const okReturn = await confirmDialog({
      title: "ফেরত নিশ্চিত করবেন?",
      message: `${entry.productName} · ব্যাচ ${entry.batch.batchNumber ?? "জানা নাই"} · মেয়াদ ${entry.batch.expiryYearMonth || "জানা নাই"}\nপরিমাণ ${baseQty} পিস · মূল্য ${formatTaka(planned.plan.valuePaisa)}\nকারণ: ${RETURN_REASON_LABELS[returnReason]}\n${returnSettlement === "cash_refund" ? "নগদ টাকা ফেরত পেয়েছেন" : "বাকি থেকে কমবে"}`,
      confirmLabel: "হ্যাঁ, ফেরত দিন",
      cancelLabel: "না, ফিরে যাই",
      tone: "danger",
    });
    if (!okReturn) return;
    setSavingId(supplierId);
    setErrorText("");
    try {
      const result = await recordSupplierReturn({
        returnId: returnAttemptId,
        supplierId,
        batchId: entry.batch.id,
        quantityBaseUnits: baseQty,
        settlement: returnSettlement,
        reason: returnReason as SupplierReturnReason,
      });
      setMessage(
        tr(`${supplierName} কে ${entry.productName} ফেরত হয়েছে, মূল্য ${formatTaka(result.record.valuePaisa)}`) +
          (returnSettlement === "cash_refund"
            ? tr(" — নগদ ফেরত পেয়েছেন")
            : result.balanceAfterPaisa < 0
              ? tr(` — অগ্রিম এখন ${formatTaka(-result.balanceAfterPaisa)}`)
              : tr(` — বাকি এখন ${formatTaka(result.balanceAfterPaisa)}`)),
      );
      setReturnQty("");
      setReturnBatchId("");
      setReturnReason("");
      setReturnAttemptId(newId("supplier-return"));
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "ফেরত সেভ হয়নি");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="সরবরাহকারী ও বাকি"
        subtitle="কোম্পানি / SR অনুযায়ী পাওনা ও জমার ইতিহাস"
        onBack={onBack}
      />

      <div className="rounded-2xl border border-amber-200 bg-warnbg p-4">
        <p className="text-base font-semibold text-warnink">
          মোট সরবরাহকারী বাকি
        </p>
        <p className="mt-1 text-3xl font-bold text-warnink tabular-nums">
          {formatTaka(totalDuePaisa)}
        </p>
        {totals.advancePaisa > 0 ? (
          <p className="mt-1 text-base font-bold text-warnink tabular-nums">
            অগ্রিম দেওয়া আছে {formatTaka(totals.advancePaisa)} ({totals.advanceCount} জনের কাছে) · নিট বাকি {formatTaka(totals.netDuePaisa)}
          </p>
        ) : null}
      </div>

      <Collapsible title="+ নতুন সরবরাহকারী যোগ করুন" summary="নাম, ফোন, আগের বাকি">
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="নাম / কোম্পানি"
            className={inputCls}
          />
          <input
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="ফোন নম্বর (ঐচ্ছিক)"
            inputMode="tel"
            className={inputCls}
          />
          <input
            value={newOpeningDue}
            onChange={(e) => setNewOpeningDue(e.target.value)}
            placeholder="আগের বাকি টাকা (থাকলে)"
            inputMode="decimal"
            className={inputCls}
          />
          <button
            type="button"
            onClick={() => void handleAddSupplier()}
            className="min-h-12 shrink-0 rounded-xl bg-amber-600 px-5 font-bold text-white active:scale-[0.98]"
          >
            যোগ করুন
          </button>
        </div>
      </Collapsible>


      <section className="space-y-3">
        {rows.length === 0 && (
          <EmptyState
            title="এখনো সরবরাহকারী নাই"
            hint="কেনার সময় নাম দিলেই যোগ হয়ে যাবে, অথবা উপরে ট্যাপ করে যোগ করুন।"
          />
        )}
        {rows.map((row) => (
          <div
            key={row.supplierId}
            className="rounded-2xl border border-line bg-card p-4 "
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 break-words">
                <p className="text-lg font-bold text-ink">{row.name}</p>
                <p className="text-base text-ink3">
                  {row.phone ? `ফোন ${row.phone} • ` : ""}
                  {row.company ? `${row.company} • ` : ""}
                  {row.oldestDueAt
                    ? `সবচেয়ে পুরানো বাকি: ${new Date(row.oldestDueAt).toLocaleDateString(dateLocale())}`
                    : row.openingDuePaisa > 0
                      ? "শুরুর বাকি আছে"
                      : "বাকি নাই"}
                </p>
              </div>
              <p
                className={`shrink-0 text-xl font-bold tabular-nums ${
                  row.balancePaisa > 0
                    ? "text-warnink"
                    : row.balancePaisa < 0
                      ? "text-sky-700"
                      : "text-accentdark"
                }`}
              >
                {row.balancePaisa > 0
                  ? `বাকি ${formatTaka(row.balancePaisa)}`
                  : row.balancePaisa < 0
                    ? `অগ্রিম ${formatTaka(-row.balancePaisa)}`
                    : formatTaka(0)}
              </p>
            </div>

            {row.balancePaisa > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setPayAmounts((prev) => ({
                    ...prev,
                    [row.supplierId]: String(row.balancePaisa / 100),
                  }))
                }
                className="mt-3 min-h-12 rounded-xl border-2 border-warnink bg-warnbg px-4 text-base font-bold text-warnink"
              >
                পুরো বাকি দিলাম ({formatTaka(row.balancePaisa)})
              </button>
            ) : null}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                inputMode="decimal"
                value={payAmounts[row.supplierId] ?? ""}
                onChange={(e) =>
                  setPayAmounts((prev) => ({
                    ...prev,
                    [row.supplierId]: e.target.value,
                  }))
                }
                placeholder={row.balancePaisa > 0 ? "এখন কত দিলাম (টাকা)" : "অগ্রিম কত দিলাম (টাকা)"}
                className={inputCls}
              />
              <input
                value={payNotes[row.supplierId] ?? ""}
                onChange={(e) =>
                  setPayNotes((prev) => ({
                    ...prev,
                    [row.supplierId]: e.target.value,
                  }))
                }
                placeholder="নোট (না দিলেও চলবে)"
                className={inputCls}
              />
              <button
                type="button"
                disabled={savingId === row.supplierId}
                onClick={() => void handlePay(row.supplierId, row.name, row.balancePaisa)}
                className="min-h-14 rounded-xl bg-accent px-5 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-40"
              >
                {savingId === row.supplierId ? "সেভ হচ্ছে…" : row.balancePaisa > 0 ? "বাকি পরিশোধ" : "অগ্রিম দিন"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (editId === row.supplierId) {
                  setEditId(null);
                } else {
                  setEditId(row.supplierId);
                  setEditName(row.name);
                  setEditPhone(row.phone ?? "");
                  setEditCompany(row.company ?? "");
                  setEditOpeningDue(paisaToTakaString(row.openingDuePaisa));
                }
              }}
              className="mt-3 mr-2 min-h-12 rounded-xl border border-accent bg-card px-4 text-base font-bold text-accentdark"
            >
              {editId === row.supplierId ? "ঠিক করা বন্ধ করুন" : "নাম/ফোন/শুরুর বাকি ঠিক করুন"}
            </button>
            {editId === row.supplierId && (
              <div className="mt-3 grid gap-2 rounded-xl bg-raised p-3 sm:grid-cols-2">
                <input value={editName} onChange={(e) => setEditName(e.target.value)}
                  placeholder="নাম" className={inputCls} />
                <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="ফোন নম্বর" inputMode="tel" className={inputCls} />
                <input value={editCompany} onChange={(e) => setEditCompany(e.target.value)}
                  placeholder="কোম্পানি (ঐচ্ছিক)" className={inputCls} />
                <input value={editOpeningDue} onChange={(e) => setEditOpeningDue(e.target.value)}
                  placeholder="শুরুর বাকি টাকা" inputMode="decimal" className={inputCls} />
                <button
                  type="button"
                  onClick={() => {
                    void editSupplier(row.supplierId, {
                      name: editName, phone: editPhone, company: editCompany,
                      openingDuePaisa: parseTaka(editOpeningDue),
                    }).then(() => { setMessage("সরবরাহকারীর তথ্য ঠিক করা হয়েছে"); setEditId(null); setErrorText(""); })
                      .catch((e) => setErrorText(e instanceof Error ? e.message : "ঠিক হয়নি"));
                  }}
                  className="min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
                >
                  ঠিক করে সেভ করুন
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setReturnFor(returnFor === row.supplierId ? null : row.supplierId);
                setReturnBatchId("");
                setReturnQty("");
              }}
              className="mt-3 mr-2 min-h-12 rounded-xl border border-warnink bg-warnbg px-4 text-base font-bold text-warnink"
            >
              {returnFor === row.supplierId ? "ফেরত বন্ধ করুন" : "ওষুধ ফেরত দিন"}
            </button>
            {returnFor === row.supplierId && (
              <div className="mt-3 grid gap-2 rounded-xl bg-raised p-3 sm:grid-cols-2">
                <select value={returnBatchId} onChange={(e) => setReturnBatchId(e.target.value)} className={inputCls}>
                  <option value="">কোন ওষুধ ফেরত দেবেন?</option>
                  {(returnable ?? []).map((r) => (
                    <option key={r.batch.id} value={r.batch.id}>
                      {r.productName} · ব্যাচ {r.batch.batchNumber ?? "জানা নাই"} · মেয়াদ {r.batch.expiryYearMonth || "জানা নাই"} · স্টক {r.batch.quantityBaseUnits} পিস
                      {r.batch.looseQuantityBaseUnits > 0 ? ` (খোলা ${r.batch.looseQuantityBaseUnits})` : ""}
                      {` · কেনা ${new Date(r.batch.createdAt).toLocaleDateString(dateLocale())}`}
                      {r.batch.costPerBaseUnitPaisa != null ? ` · পিস খরচ ${formatTaka(r.batch.costPerBaseUnitPaisa)}` : ""}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input value={returnQty} onChange={(e) => setReturnQty(e.target.value)}
                    placeholder="পরিমাণ" inputMode="numeric" className={inputCls} />
                  <select value={returnUnit} onChange={(e) => setReturnUnit(e.target.value as "piece" | "strip")} className={inputCls}>
                    <option value="strip">স্ট্রিপ</option>
                    <option value="piece">পিস</option>
                  </select>
                </div>
                <select value={returnReason} onChange={(e) => setReturnReason(e.target.value as SupplierReturnReason)} className={inputCls}>
                  <option value="">ফেরতের কারণ বাছুন</option>
                  {Object.entries(RETURN_REASON_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                <select value={returnSettlement} onChange={(e) => setReturnSettlement(e.target.value as SupplierReturnSettlement)} className={inputCls}>
                  <option value="due_reduction">বাকি থেকে কমবে</option>
                  <option value="cash_refund">নগদ টাকা ফেরত পেয়েছি</option>
                </select>
                <button type="button" disabled={savingId === row.supplierId}
                  onClick={() => void handleReturn(row.supplierId, row.name)}
                  className="min-h-12 rounded-xl bg-amber-600 px-5 font-bold text-white disabled:opacity-40">
                  {savingId === row.supplierId ? "সেভ হচ্ছে…" : "ফেরত সেভ করুন"}
                </button>
                {(returnable ?? []).length === 0 && (
                  <p className="text-base text-ink3">এই সরবরাহকারীর ফেরত দেওয়ার মতো স্টক নাই।</p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                setHistoryFor(
                  historyFor === row.supplierId ? null : row.supplierId,
                )
              }
              className="mt-3 min-h-12 rounded-xl border border-line bg-raised px-4 text-base font-bold text-ink2"
            >
              {historyFor === row.supplierId
                ? "ইতিহাস বন্ধ করুন"
                : "কেনা ও পরিশোধের ইতিহাস"}
            </button>

            {historyFor === row.supplierId && (
              <div className="mt-3 space-y-2">
                {(history ?? []).length === 0 && (
                  <p className="text-base text-ink3">ইতিহাস নাই</p>
                )}
                {(history ?? []).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised px-4 py-2 text-base"
                  >
                    <span className="min-w-0 break-words font-semibold text-ink">
                      {entry.labelBangla}
                      <span className="block text-base font-medium text-ink3">
                        {new Date(entry.createdAt).toLocaleString(dateLocale())}
                      </span>
                      {entry.memoPhotoDataUrl && (
                        <button type="button" onClick={() => setMemoFull(entry.memoPhotoDataUrl ?? null)} className="mt-1 block">
                          <img src={entry.memoPhotoDataUrl} alt="মেমোর ছবি" className="h-14 w-14 rounded-lg border border-line object-cover" />
                        </button>
                      )}
                    </span>
                    <span className="shrink-0 text-right font-bold tabular-nums">
                      {formatTaka(entry.amountPaisa)}
                      <span
                        className={`block text-base ${entry.balanceDeltaPaisa > 0 ? "text-warnink" : "text-accentdark"}`}
                      >
                        বাকি {entry.balanceDeltaPaisa > 0 ? "+" : ""}
                        {formatTaka(entry.balanceDeltaPaisa)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>
      {memoFull && (
        <ModalPortal>
        <button type="button" onClick={() => setMemoFull(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4" aria-label="ছবি বন্ধ করুন">
          <img src={memoFull} alt="মেমোর ছবি বড়" className="max-h-full max-w-full rounded-xl" />
        </button>
        </ModalPortal>
      )}
    </div>
  );
}
