import { confirmDialog } from "../../ui/dialogs";
import { confirmCashGate } from "../../ui/cashGate";
import { dateLocale } from "../../i18n";
import { useMemo, useState } from "react";
import { Undo2 } from "lucide-react";
import { db, newId } from "../../db/database";
import {
  listReturnableSales,
  recordCustomerReturn,
  type ReturnableSale,
} from "../../db/returnService";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka, parseTaka } from "../../domain/money";
import {
  defaultRefundPaisa,
  type ReturnCondition,
  type ReturnForm,
} from "../../domain/saleReturn";

const CONDITIONS: { id: ReturnCondition; label: string; hint: string }[] = [
  { id: "good", label: "ভালো আছে", hint: "আবার বিক্রি হবে" },
  { id: "damaged", label: "নষ্ট / ভাঙা", hint: "স্টকে ফিরবে না" },
  { id: "expired", label: "মেয়াদ শেষ", hint: "স্টকে ফিরবে না" },
];

function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat(dateLocale(), {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Customer return (spec 9.12). Exchange = take the return here (cash back),
 * then do the new sale normally, so the difference is never hidden.
 */
export function CustomerReturnPanel({ onClose }: { onClose: () => void }) {
  const { data } = useLiveData(async () => ({
    sales: await listReturnableSales(30),
    products: await db.products.toArray(),
  }));
  const [saleId, setSaleId] = useState<string | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState("");
  const [form, setForm] = useState<ReturnForm>("sealed");
  const [condition, setCondition] = useState<ReturnCondition>("good");
  const [refundText, setRefundText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");
  const [attemptId, setAttemptId] = useState(() => newId("return"));

  const sale: ReturnableSale | undefined = data?.sales.find(
    (s) => s.sale.id === saleId,
  );
  const picked = sale?.items.find((i) => i.item.id === itemId);
  const product = data?.products.find((p) => p.id === picked?.item.productId);
  const looseCapable = (product?.piecesPerStrip ?? 1) > 1;
  const qty = Number(qtyText);
  const validQty =
    Number.isInteger(qty) && qty > 0 && qty <= (picked?.leftBaseUnits ?? 0);

  const suggested = useMemo(() => {
    if (!picked || !sale || !validQty) return 0;
    return defaultRefundPaisa(picked.item, sale.sale, qty);
  }, [picked, sale, validQty, qty]);

  function pickItem(id: string, left: number, soldAs?: string) {
    setItemId(id);
    setQtyText(left > 0 ? "1" : "");
    setRefundText("");
    // Default to how it was sold: loose pieces come back loose, a sealed
    // strip comes back sealed. Owner can still change it.
    setForm(soldAs === "piece" ? "loose" : "sealed");
    setCondition("good");
    setErrorText("");
    setMessage("");
    setAttemptId(newId("return"));
  }

  const refundPaisa = refundText.trim() ? parseTaka(refundText) : suggested;

  async function submit() {
    if (!picked || !validQty || busy) return;
    const lines =
      condition === "good"
        ? "আবার বিক্রির স্টকে যোগ হবে"
        : "স্টকে ফিরবে না (শুধু রেকর্ড থাকবে)";
    if (!(await confirmCashGate({ cashOutPaisa: refundPaisa }))) return;
    const ok = await confirmDialog({
      title: "ফেরত নিশ্চিত করবেন?",
      message: `${picked.item.productNameSnapshot} × ${qty}\nগ্রাহককে ফেরত: ${formatTaka(refundPaisa)}\n${lines}`,
      confirmLabel: "নিশ্চিত",
    });
    if (!ok) return;
    setBusy(true);
    setErrorText("");
    try {
      await recordCustomerReturn({
        returnId: attemptId,
        saleItemId: picked.item.id,
        quantityBaseUnits: qty,
        form: looseCapable ? form : "sealed",
        condition,
        refundPaisa,
        note,
      });
      setMessage(
        `ফেরত নেওয়া হয়েছে — ড্রয়ার থেকে ${formatTaka(refundPaisa)} দিন। অন্য ওষুধ দিলে সেটা নতুন বিক্রিতে তুলুন।`,
      );
      setItemId(null);
      setQtyText("");
      setNote("");
      setAttemptId(newId("return"));
    } catch (error) {
      setErrorText(
        error instanceof Error ? error.message : "ফেরত সেভ হয়নি, আবার চেষ্টা করুন",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="গ্রাহক ফেরত"
      className="space-y-4 rounded-2xl border border-line bg-card p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-ink">
          <Undo2 className="h-6 w-6 text-accentdark" aria-hidden="true" />
          গ্রাহক ফেরত
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-xl border border-line px-4 font-bold text-ink2"
        >
          বন্ধ করুন
        </button>
      </div>
      {message ? (
        <p className="rounded-xl bg-accentsoft p-3 text-lg font-bold text-accentdark">
          {message}
        </p>
      ) : null}
      {errorText ? (
        <p role="alert" className="rounded-xl bg-dangerbg p-3 text-lg font-bold text-dangerink">
          {errorText}
        </p>
      ) : null}

      <div>
        <p className="mb-2 text-lg font-bold text-ink">১. কোন বিক্রি থেকে? (গত ৩০ দিন)</p>
        {!data ? null : data.sales.length === 0 ? (
          <p className="text-lg text-ink2">ফেরত নেওয়ার মতো বিক্রি নাই</p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-auto">
            {data.sales.map(({ sale: s, items }) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSaleId(s.id);
                    setItemId(null);
                  }}
                  className={`w-full rounded-xl border px-4 py-3 text-left ${
                    saleId === s.id
                      ? "border-accent bg-accentsoft"
                      : "border-line bg-card"
                  }`}
                >
                  <span className="block text-base text-ink3">
                    {timeLabel(s.createdAt)} • {formatTaka(s.totalPaisa)}
                  </span>
                  <span className="block text-lg font-semibold text-ink">
                    {items.map((i) => i.item.productNameSnapshot).join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {sale ? (
        <div>
          <p className="mb-2 text-lg font-bold text-ink">২. কোন ওষুধ?</p>
          <ul className="space-y-2">
            {sale.items.map(({ item, leftBaseUnits, returnedBaseUnits }) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={leftBaseUnits <= 0}
                  onClick={() => pickItem(item.id, leftBaseUnits, item.soldAs)}
                  className={`w-full rounded-xl border px-4 py-3 text-left disabled:opacity-40 ${
                    itemId === item.id
                      ? "border-accent bg-accentsoft"
                      : "border-line bg-card"
                  }`}
                >
                  <span className="block text-lg font-semibold text-ink">
                    {item.productNameSnapshot}
                  </span>
                  <span className="block text-base text-ink3">
                    বিক্রি {item.quantityBaseUnits} • ফেরত হয়েছে {returnedBaseUnits}{" "}
                    • বাকি {leftBaseUnits}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {picked ? (
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-lg font-bold text-ink">
              ৩. কয়টি ফেরত? (সর্বোচ্চ {picked.leftBaseUnits})
            </span>
            <input
              inputMode="numeric"
              value={qtyText}
              onChange={(e) => {
                setQtyText(e.target.value.replace(/\D/g, ""));
                setRefundText("");
              }}
              className="w-full rounded-xl border border-line bg-card px-4 text-xl font-bold"
            />
          </label>

          {looseCapable ? (
            <div>
              <p className="mb-2 text-lg font-bold text-ink">কেমন অবস্থায়?</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["sealed", "সিল করা স্ট্রিপ"],
                    ["loose", "খোলা / কাটা পিস"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setForm(id)}
                    className={`min-h-14 rounded-xl border px-3 text-lg font-bold ${
                      form === id
                        ? "border-accent bg-accentsoft text-accentdark"
                        : "border-line bg-card text-ink2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <p className="mb-2 text-lg font-bold text-ink">ওষুধের অবস্থা</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {CONDITIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCondition(c.id)}
                  className={`rounded-xl border px-3 py-3 text-left ${
                    condition === c.id
                      ? "border-accent bg-accentsoft"
                      : "border-line bg-card"
                  }`}
                >
                  <span className="block text-lg font-bold text-ink">{c.label}</span>
                  <span className="block text-base text-ink3">{c.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-lg font-bold text-ink">
              গ্রাহককে ফেরত টাকা (ডিসকাউন্ট বাদে হিসাব করা: {formatTaka(suggested)})
            </span>
            <input
              inputMode="decimal"
              value={refundText}
              placeholder={String(suggested / 100)}
              onChange={(e) => setRefundText(e.target.value)}
              className="w-full rounded-xl border border-line bg-card px-4 text-xl font-bold"
            />
          </label>
          {suggested % 100 !== 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-ink2">
                পয়সা মেলাতে গোল টাকা দিতে চাইলে:
              </span>
              {[Math.floor(suggested / 100), Math.ceil(suggested / 100)]
                .filter((v, i, a) => a.indexOf(v) === i)
                .map((taka) => (
                  <button
                    key={taka}
                    type="button"
                    onClick={() => setRefundText(String(taka))}
                    className="min-h-12 rounded-xl border-2 border-line bg-card px-4 font-bold tabular-nums"
                  >
                    {formatTaka(taka * 100)}
                  </button>
                ))}
            </div>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-lg font-bold text-ink">নোট (ঐচ্ছিক)</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-line bg-card px-4"
            />
          </label>
          <button
            type="button"
            disabled={!validQty || busy}
            onClick={() => void submit()}
            className="min-h-16 w-full rounded-2xl bg-accent px-6 text-xl font-bold text-white disabled:opacity-40"
          >
            {busy ? "সেভ হচ্ছে…" : `ফেরত নিন — ${formatTaka(refundPaisa)} ফেরত`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
