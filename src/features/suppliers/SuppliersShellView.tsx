import { useState } from "react";
import { ScreenHeader } from "../../components/StatusBadge";
import { newId } from "../../db/database";
import {
  addSupplierWithDetails,
  editSupplier,
  listSupplierBalances,
  listSupplierHistory,
  recordSupplierPayment,
} from "../../db/purchaseService";
import { paisaToTakaString } from "../../domain/money";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka, takaToPaisa } from "../../domain/money";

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
  const [paymentAttemptIds, setPaymentAttemptIds] = useState<
    Record<string, string>
  >({});

  const { data: balances } = useLiveData(() => listSupplierBalances());
  const { data: history } = useLiveData(
    () => (historyFor ? listSupplierHistory(historyFor) : Promise.resolve([])),
    [historyFor],
  );

  const rows = balances ?? [];
  const totalDuePaisa = rows.reduce(
    (s, r) => s + Math.max(0, r.balancePaisa),
    0,
  );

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

  async function handlePay(supplierId: string, supplierName: string) {
    const amountPaisa = parseTaka(payAmounts[supplierId] ?? "");
    if (amountPaisa <= 0) {
      setErrorText("টাকার পরিমাণ দিন");
      return;
    }
    if (savingId) return;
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
        `${supplierName} কে ${formatTaka(amountPaisa)} দেওয়া হয়েছে ` +
          (result.balanceAfterPaisa > 0
            ? `বাকি এখন ${formatTaka(result.balanceAfterPaisa)}`
            : result.balanceAfterPaisa < 0
              ? `অগ্রিম এখন ${formatTaka(-result.balanceAfterPaisa)}`
              : "বাকি শেষ"),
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
      </div>

      <section className="rounded-2xl border border-line bg-card p-4 ">
        <h3 className="mb-2 text-base font-bold text-ink">নতুন সরবরাহকারী</h3>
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
      </section>

      {message && (
        <p className="rounded-xl bg-accentsoft px-4 py-3 font-semibold text-accentdark">
          {message}
        </p>
      )}
      {errorText && (
        <p className="rounded-xl bg-dangerbg px-4 py-3 font-semibold text-dangerink">
          {errorText}
        </p>
      )}

      <section className="space-y-3">
        {rows.length === 0 && (
          <p className="rounded-2xl border border-line bg-card p-4 text-ink2">
            এখনো সরবরাহকারী নাই। কেনার সময় নাম দিলেই যোগ হয়ে যাবে।
          </p>
        )}
        {rows.map((row) => (
          <div
            key={row.supplierId}
            className="rounded-2xl border border-line bg-card p-4 "
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-ink">{row.name}</p>
                <p className="text-base text-ink3">
                  {row.phone ? `ফোন ${row.phone} • ` : ""}
                  {row.company ? `${row.company} • ` : ""}
                  {row.oldestDueAt
                    ? `সবচেয়ে পুরানো বাকি: ${new Date(row.oldestDueAt).toLocaleDateString("bn-BD")}`
                    : row.openingDuePaisa > 0
                      ? "শুরুর বাকি আছে"
                      : "বাকি নাই"}
                </p>
              </div>
              <p
                className={`text-xl font-bold tabular-nums ${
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
                placeholder="এখন কত দিলাম (টাকা)"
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
                onClick={() => void handlePay(row.supplierId, row.name)}
                className="min-h-12 rounded-xl bg-emerald-600 px-5 font-bold text-white active:scale-[0.98] disabled:opacity-40"
              >
                {savingId === row.supplierId ? "সেভ হচ্ছে…" : "বাকি পরিশোধ"}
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
                    className="flex items-center justify-between rounded-xl bg-raised px-4 py-2 text-base"
                  >
                    <span className="font-semibold text-ink">
                      {entry.labelBangla}
                      <span className="block text-base font-medium text-ink3">
                        {new Date(entry.createdAt).toLocaleString("bn-BD")}
                      </span>
                    </span>
                    <span className="text-right font-bold tabular-nums">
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
    </div>
  );
}
