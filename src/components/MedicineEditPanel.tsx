import { confirmDialog } from "../ui/dialogs";
import { useEscape } from "../ui/useEscape";
import { ModalPortal } from "../ui/ModalPortal";
import { useMemo, useState } from "react";
import type { StockRow } from "../db/repositories";
import { editProductAndBatch, editProductOnly } from "../db/stockService";
import { formatTaka, paisaToTakaString, takaToPaisa } from "../domain/money";
import { splitSealedLoose } from "../domain/stockEdit";
import { formatStockDisplay } from "../domain/units";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg";
const labelCls = "text-base font-bold text-ink2";

function parseTaka(text: string): number {
  try {
    return Math.max(0, takaToPaisa(text || "0"));
  } catch {
    return 0;
  }
}

/**
 * Tap a medicine in any list (stock, reports, shopping list) -> fix its price, name, or the actual
 * count on the shelf. Quantity changes ask for a reason and are recorded
 * as an adjustment movement; price changes apply from the next sale.
 */
export function MedicineEditPanel({
  row,
  initialBatchId,
  onClose,
  onSaved,
}: {
  row: StockRow;
  initialBatchId?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  useEscape(true, onClose);
  const product = row.product;
  const batches = row.batches;
  const [batchId, setBatchId] = useState(
    initialBatchId && batches.some((b) => b.id === initialBatchId)
      ? initialBatchId
      : (batches[0]?.id ?? ""),
  );
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];

  const [brandName, setBrandName] = useState(product.brandName);
  const [genericName, setGenericName] = useState(product.genericName);
  const [strength, setStrength] = useState(product.strength);
  const [company, setCompany] = useState(product.company);
  const [aliases, setAliases] = useState(product.aliases.join(", "));
  const [piecesPerStrip, setPiecesPerStrip] = useState(
    String(product.piecesPerStrip),
  );
  const [mrpStrip, setMrpStrip] = useState(
    product.defaultMrpPerStripPaisa != null
      ? paisaToTakaString(product.defaultMrpPerStripPaisa)
      : "",
  );
  const [mrpPiece, setMrpPiece] = useState(
    paisaToTakaString(product.defaultMrpPerBaseUnitPaisa),
  );
  const [threshold, setThreshold] = useState(
    String(product.lowStockThresholdBaseUnits),
  );
  const [isAntibiotic, setIsAntibiotic] = useState(product.isAntibiotic);
  const [isPrescriptionOnly, setIsPrescriptionOnly] = useState(
    product.isPrescriptionOnly,
  );
  const [isControlled, setIsControlled] = useState(product.isControlled);

  const split = useMemo(
    () =>
      batch
        ? splitSealedLoose(batch, product.piecesPerStrip)
        : { sealedStrips: 0, looseUnits: 0 },
    [batch, product.piecesPerStrip],
  );
  const [sealed, setSealed] = useState(String(split.sealedStrips));
  const [loose, setLoose] = useState(String(split.looseUnits));
  const [baseQty, setBaseQty] = useState(String(batch?.quantityBaseUnits ?? 0));
  const [expiry, setExpiry] = useState(batch?.expiryYearMonth ?? "");
  const [unknownExpiry, setUnknownExpiry] = useState(
    !batch?.expiryYearMonth,
  );
  const [batchNo, setBatchNo] = useState(batch?.batchNumber ?? "");
  const [cost, setCost] = useState(
    batch?.totalCostRemainingPaisa != null
      ? paisaToTakaString(batch.totalCostRemainingPaisa)
      : "",
  );
  const [costEdited, setCostEdited] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function selectBatch(id: string) {
    const next = batches.find((b) => b.id === id);
    setBatchId(id);
    if (!next) return;
    const s = splitSealedLoose(next, product.piecesPerStrip);
    setSealed(String(s.sealedStrips));
    setLoose(String(s.looseUnits));
    setBaseQty(String(next.quantityBaseUnits));
    setExpiry(next.expiryYearMonth);
    setUnknownExpiry(!next.expiryYearMonth);
    setBatchNo(next.batchNumber ?? "");
    setCost(
      next.totalCostRemainingPaisa != null
        ? paisaToTakaString(next.totalCostRemainingPaisa)
        : "",
    );
    setCostEdited(false);
    setReason("");
  }

  const pieces = Math.max(1, Number(piecesPerStrip) || 1);
  const isStripItem = pieces > 1;
  const newTotal = isStripItem
    ? (Number(sealed) || 0) * pieces + (Number(loose) || 0)
    : Number(baseQty) || 0;
  const qtyChanged = batch ? newTotal !== batch.quantityBaseUnits : false;

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    const productInput = {
      brandName,
      genericName,
      strength,
      dosageForm: product.dosageForm,
      company,
      piecesPerStrip: pieces,
      stripsPerBox: product.stripsPerBox,
      mrpPerStripPaisa: isStripItem ? parseTaka(mrpStrip) : null,
      mrpPerBaseUnitPaisa: isStripItem
        ? Math.round(parseTaka(mrpStrip) / pieces)
        : parseTaka(mrpPiece),
      lowStockThresholdBaseUnits: Math.max(0, Number(threshold) || 0),
      aliases: aliases.split(","),
      isAntibiotic,
      isPrescriptionOnly,
      isControlled,
    };
    try {
      if (!batch) {
        await editProductOnly(product.id, productInput);
        onSaved("ওষুধের তথ্য ও দাম ঠিক করা হয়েছে");
        onClose();
        return;
      }
      const batchInput = {
        batchId: batch.id,
        sealedStrips: Number(sealed) || 0,
        looseUnits: Number(loose) || 0,
        baseQuantity: Number(baseQty) || 0,
        expiryYearMonth: unknownExpiry ? "" : expiry.trim(),
        batchNumber: batchNo,
        totalCostRemainingPaisa: cost.trim() ? parseTaka(cost) : null,
        costWasEdited: costEdited,
        reason,
      };
      const first = await editProductAndBatch(
        product.id,
        productInput,
        batchInput,
        false,
      );
      if (!first.saved) {
        const ok = await confirmDialog({
          title: "সাবধান",
          message: first.plan.confirmReasonsBangla.join("\n"),
          confirmLabel: "ঠিক আছে, সেভ করুন",
        });
        if (!ok) {
          setSaving(false);
          return;
        }
        await editProductAndBatch(product.id, productInput, batchInput, true);
      }
      onSaved(
        qtyChanged
          ? "স্টক ঠিক করা হয়েছে — কারণসহ রেকর্ড আছে"
          : "ওষুধের তথ্য ও দাম ঠিক করা হয়েছে",
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "সেভ হয়নি");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[70] flex touch-none items-center justify-center overflow-hidden overscroll-contain bg-black/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
    <section className="max-h-[calc(100dvh-1.5rem-env(safe-area-inset-bottom))] w-full max-w-3xl touch-pan-y space-y-4 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-card p-4 shadow-xl [-webkit-overflow-scrolling:touch] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xl font-bold">
            ঠিক করুন: {product.brandName} {product.strength}
          </h3>
          <p className="text-base text-ink2">
            এখন স্টক {row.stockLabel} • দাম বদলালে পরের বিক্রি থেকে নতুন দাম
            হবে, আগের বিক্রি বদলাবে না
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-xl border border-line bg-card px-4 font-bold"
        >
          বন্ধ করুন
        </button>
      </div>

      {error ? (
        <p className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {error}
        </p>
      ) : null}

      {batches.length > 1 ? (
        <div>
          <p className={labelCls}>কোন ব্যাচ ঠিক করবেন?</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {batches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => selectBatch(b.id)}
                className={`min-h-12 rounded-xl px-3 font-bold tabular-nums ${
                  batch?.id === b.id
                    ? "bg-accent text-white"
                    : "border border-line bg-card"
                }`}
              >
                ব্যাচ {b.batchNumber ?? "জানা নাই"} • মেয়াদ{" "}
                {b.expiryYearMonth || "জানা নাই"} •{" "}
                {
                  formatStockDisplay(
                    b.quantityBaseUnits,
                    b.looseQuantityBaseUnits,
                    product.piecesPerStrip,
                    product.baseUnit,
                  ).label
                }
                {b.status === "quarantined" ? " • কোয়ারেন্টিন" : ""}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isStripItem ? (
          <label className={labelCls}>
            বিক্রির দাম — প্রতি স্ট্রিপ (টাকা)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              className={inputCls}
              value={mrpStrip}
              onChange={(e) => setMrpStrip(e.target.value)}
            />
            <span className="text-base font-semibold text-ink3">
              প্রতি পিস প্রায় {formatTaka(Math.round(parseTaka(mrpStrip) / pieces))}
            </span>
          </label>
        ) : (
          <label className={labelCls}>
            বিক্রির দাম — প্রতি {product.baseUnit} (টাকা)
            <input
              type="number"
              min="0"
              inputMode="decimal"
              className={inputCls}
              value={mrpPiece}
              onChange={(e) => setMrpPiece(e.target.value)}
            />
          </label>
        )}
        <label className={labelCls}>
          স্টক কম সতর্কতা (পিসের নিচে গেলে)
          <input
            type="number"
            min="0"
            className={inputCls}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <label className="flex min-h-12 items-center gap-2 font-bold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={isAntibiotic}
              onChange={(e) => setIsAntibiotic(e.target.checked)}
            />
            অ্যান্টিবায়োটিক
          </label>
          <label className="flex min-h-12 items-center gap-2 font-bold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={isPrescriptionOnly}
              onChange={(e) => setIsPrescriptionOnly(e.target.checked)}
            />
            প্রেসক্রিপশন লাগে
          </label>
          <label className="flex min-h-12 items-center gap-2 font-bold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={isControlled}
              onChange={(e) => setIsControlled(e.target.checked)}
            />
            নিয়ন্ত্রিত ওষুধ (আলাদা রেজিস্টার)
          </label>
      </div>
      <details className="rounded-xl bg-raised px-3 py-2">
        <summary className="min-h-12 cursor-pointer select-none py-3 text-lg font-bold text-accentdark">
          নাম, কোম্পানি, স্ট্রিপে পিস (বদলাতে হলে)
        </summary>
        <div className="grid gap-3 pb-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelCls}>
          ওষুধের নাম
          <input
            className={inputCls}
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          শক্তি
          <input
            className={inputCls}
            value={strength}
            onChange={(e) => setStrength(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          জেনেরিক
          <input
            className={inputCls}
            value={genericName}
            onChange={(e) => setGenericName(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          কোম্পানি
          <input
            className={inputCls}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          অন্য নামে খুঁজলে (কমা দিয়ে)
          <input
            className={inputCls}
            placeholder="nepa, napa extra"
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          প্রতি স্ট্রিপে পিস
          <input
            type="number"
            min="1"
            className={inputCls}
            value={piecesPerStrip}
            onChange={(e) => setPiecesPerStrip(e.target.value)}
          />
        </label>
        </div>
      </details>

      {batch ? (
        <div className="space-y-3 border-t border-line pt-3">
          <h4 className="text-lg font-bold">
            এই ব্যাচের আসল পরিমাণ (তাক গুনে লিখুন)
          </h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {isStripItem ? (
              <>
                <label className={labelCls}>
                  সিল করা স্ট্রিপ
                  <input
                    type="number"
                    min="0"
                    className={inputCls}
                    value={sealed}
                    onChange={(e) => setSealed(e.target.value)}
                  />
                </label>
                <label className={labelCls}>
                  খোলা পিস
                  <input
                    type="number"
                    min="0"
                    className={inputCls}
                    value={loose}
                    onChange={(e) => setLoose(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label className={labelCls}>
                পরিমাণ ({product.baseUnit})
                <input
                  type="number"
                  min="0"
                  className={inputCls}
                  value={baseQty}
                  onChange={(e) => setBaseQty(e.target.value)}
                />
              </label>
            )}
            <label className={labelCls}>
              মেয়াদ (মাস/বছর)
              <input
                type="month"
                className={inputCls}
                disabled={unknownExpiry}
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </label>
            <label className="flex min-h-12 items-center gap-2 font-bold">
              <input
                type="checkbox"
                className="h-6 w-6"
                checked={unknownExpiry}
                onChange={(e) => setUnknownExpiry(e.target.checked)}
              />
              মেয়াদ জানা নাই (বিক্রি বন্ধ থাকবে)
            </label>
            <label className={labelCls}>
              ব্যাচ নম্বর (ঐচ্ছিক)
              <input
                className={inputCls}
                value={batchNo}
                onChange={(e) => setBatchNo(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              এই ব্যাচের বাকি কেনা দাম (টাকা)
              <input
                type="number"
                min="0"
                inputMode="decimal"
                className={inputCls}
                value={cost}
                onChange={(e) => {
                  setCost(e.target.value);
                  setCostEdited(true);
                }}
              />
            </label>
          </div>
          {qtyChanged ? (
            <div className="space-y-2 rounded-xl bg-warnbg p-3">
              <p className="font-bold text-warnink tabular-nums">
                পরিমাণ {batch.quantityBaseUnits} থেকে {newTotal} হচ্ছে।
                কারণ লিখুন, রেকর্ড থাকবে।
              </p>
              <div className="flex flex-wrap gap-2">
                {["গুনে কম পেলাম", "গুনে বেশি পেলাম", "ভুল এন্ট্রি হয়েছিল", "নষ্ট/ভাঙা"].map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setReason(r)}
                      className={`min-h-12 rounded-xl px-3 font-bold ${
                        reason === r
                          ? "bg-accent text-white"
                          : "border border-line bg-card"
                      }`}
                    >
                      {r}
                    </button>
                  ),
                )}
              </div>
              <input
                className={inputCls}
                placeholder="কারণ লিখুন"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="rounded-xl bg-raised p-3 font-bold text-ink2">
          এই ওষুধের কোনো ব্যাচ নাই — দাম/নাম ঠিক করা যাবে, স্টক যোগ করতে
          নিচের শুরুর স্টক বা কেনা ব্যবহার করুন।
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 border-t-2 border-accent bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-5 sm:-mb-5">
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-14 rounded-xl border-2 border-line bg-card px-5 text-lg font-bold"
          >
            বাতিল
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="min-h-14 flex-1 rounded-xl bg-accent px-5 text-lg font-bold text-white disabled:opacity-50 sm:flex-none"
          >
            {saving ? "সেভ হচ্ছে…" : "ঠিক করে সেভ করুন"}
          </button>
        </div>
      </div>
    </section>
    </div>
    </ModalPortal>
  );
}
