import { toast } from "../../ui/toast";
import { useEscape } from "../../ui/useEscape";
import { confirmDialog } from "../../ui/dialogs";
import { ModalPortal } from "../../ui/ModalPortal";
import { productExpiredBadge, summarizeProductStock } from "../../domain/expiry";
import { confirmCashGate } from "../../ui/cashGate";
import { calculatePiecePricePaisa } from "../../domain/money";
import { tr } from "../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { setDirty } from "../../app/dirtyGuard";
import { CustomerReturnPanel } from "./CustomerReturnPanel";
import { PauseCircle, Printer, RotateCcw, Trash2 } from "lucide-react";
import { ScreenHeader } from "../../components/StatusBadge";
import { MedicineSearchField } from "../../components/MedicineSearchField";
import { db, newId, type HeldBillRecord } from "../../db/database";
import {
  completeSale,
  deleteHeldBill,
  getLastCompletedSale,
  getRecentProductIds,
  holdBill,
  listAntibioticRegister,
  listHeldBills,
  parseHeldBill,
  undoSale,
  SaleError,
} from "../../db/saleService";
import { useLiveData } from "../../db/useLiveData";
import {
  formatTaka,
  takaToPaisa,
  type DiscountInput,
  type RoundingMode,
} from "../../domain/money";
import {
  previewCart,
  saleConfirmationReasons,
  cartLinesFromSaleItems,
  estimateCartLinePaisa,
  shortCartLines,
  type CartLine,
} from "../../domain/saleCart";
import { searchProducts } from "../../domain/search";
import type { Product, SaleUnit } from "../../domain/types";
import { formatStockDisplay } from "../../domain/units";
import { SALE_DONE_EVENT } from "../../app/shortcuts";
import { ReceiptPrint } from "./ReceiptPrint";
import { AddMedicineMini } from "../stock/AddMedicineMini";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold tabular-nums";
const chipCls =
  "min-h-14 rounded-xl border-2 px-4 text-lg font-bold transition-colors active:scale-[0.98]";

function parseTaka(text: string): number {
  try {
    return Math.max(0, takaToPaisa(text || "0"));
  } catch {
    return 0;
  }
}

export function SaleShellView({ onBack }: { onBack: () => void }) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discountMode, setDiscountMode] = useState<"taka" | "percent">("taka");
  const [discountText, setDiscountText] = useState("");
  const [roundingMode, setRoundingMode] = useState<RoundingMode>("exact");
  const [gaveText, setGaveText] = useState("");
  const [bakiName, setBakiName] = useState("");
  const [showBaki, setShowBaki] = useState(false);
  const [prescriptionRef, setPrescriptionRef] = useState("");
  const [allowInsufficient, setAllowInsufficient] = useState(false);
  const [allowLoose, setAllowLoose] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");

  // Results appear as a toast, visible wherever the page is scrolled to.
  useEffect(() => {
    if (message) toast(message, "success");
  }, [message]);
  useEffect(() => {
    if (errorText) toast(errorText, "error");
  }, [errorText]);
  const [saleAttemptId, setSaleAttemptId] = useState(() => newId("sale"));
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [heldBillId, setHeldBillId] = useState<string | null>(null);
  const [showReturn, setShowReturn] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  useEscape(showReceipt, () => setShowReceipt(false));

  useEffect(() => {
    setDirty("sale", lines.length > 0);
    return () => setDirty("sale", false);
  }, [lines.length]);

  const { data } = useLiveData(async () => {
    const [products, batches, recentIds, held, last, register] =
      await Promise.all([
        db.products.toArray(),
        db.batches.toArray(),
        getRecentProductIds(8),
        listHeldBills(),
        getLastCompletedSale(),
        listAntibioticRegister(5),
      ]);
    return { products, batches, recentIds, held, last, register };
  });

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const products = data?.products ?? [];
  const batches = data?.batches ?? [];
  // Sellable stock only: expired / unknown-expiry (quarantined) batches are
  // never counted here, so search never promises stock that cannot be sold.
  const stockSummaryByProduct = useMemo(() => {
    const map = new Map<string, ReturnType<typeof summarizeProductStock>>();
    for (const product of products)
      map.set(
        product.id,
        summarizeProductStock(batches.filter((b) => b.productId === product.id)),
      );
    return map;
  }, [products, batches]);
  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const [id, sum] of stockSummaryByProduct)
      map.set(id, sum.sellableBaseUnits);
    return map;
  }, [stockSummaryByProduct]);
  const looseByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const [id, sum] of stockSummaryByProduct)
      map.set(id, sum.looseSellableBaseUnits);
    return map;
  }, [stockSummaryByProduct]);

  const expiredBadgeByProduct = useMemo(() => {
    const map = new Map<string, ReturnType<typeof productExpiredBadge>>();
    for (const product of products)
      map.set(
        product.id,
        productExpiredBadge(batches.filter((b) => b.productId === product.id)),
      );
    return map;
  }, [products, batches]);

  const results = useMemo(
    () =>
      query.trim() ? searchProducts(products, query, stockByProduct, 8) : [],
    [products, query, stockByProduct],
  );
  const recentProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    const recent = (data?.recentIds ?? [])
      .map((id) => byId.get(id))
      .filter(Boolean) as Product[];
    if (recent.length > 0) return recent;
    return searchProducts(products, "", stockByProduct, 8).filter(
      (p) => (stockByProduct.get(p.id) ?? 0) > 0,
    );
  }, [products, data?.recentIds, stockByProduct]);

  const discount: DiscountInput | null = useMemo(() => {
    const value = Number(discountText);
    if (!discountText || !Number.isFinite(value) || value <= 0) return null;
    return discountMode === "taka"
      ? { mode: "taka", amountPaisa: parseTaka(discountText) }
      : { mode: "percent", percent: value };
  }, [discountMode, discountText]);

  const preview = useMemo(
    () =>
      previewCart(products, batches, lines, {
        discount,
        roundingMode,
        bakiName: showBaki ? bakiName : null,
        prescriptionReference: prescriptionRef || null,
        allowInsufficientStock: allowInsufficient,
        allowLooseForSealedUnit: allowLoose,
        controlledConfirmed: Boolean(prescriptionRef.trim()),
      }),
    [
      products,
      batches,
      lines,
      discount,
      roundingMode,
      showBaki,
      bakiName,
      prescriptionRef,
      allowInsufficient,
      allowLoose,
    ],
  );
  const plan = preview.ok ? preview.plan : null;
  // Flags come from the cart itself, not the plan, because a controlled
  // medicine blocks the plan until the Rx/reason below is filled in.
  const cartFlags = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    let anti = false;
    let rx = false;
    let controlled = false;
    for (const line of lines) {
      const p = byId.get(line.productId);
      if (!p) continue;
      anti = anti || p.isAntibiotic;
      rx = rx || p.isPrescriptionOnly;
      controlled = controlled || p.isControlled;
    }
    return { anti, rx, controlled };
  }, [lines, products]);
  const totalPaisa = plan?.totalPaisa ?? 0;
  // Most sales are exact cash: with nothing typed, the customer paid the bill.
  const gavePaisa = gaveText.trim() === "" ? totalPaisa : parseTaka(gaveText);
  const changePaisa = gavePaisa >= totalPaisa ? gavePaisa - totalPaisa : 0;
  const shortfallPaisa = Math.max(0, totalPaisa - gavePaisa);
  const canDone =
    Boolean(plan) &&
    lines.length > 0 &&
    !saving &&
    (shortfallPaisa === 0 || (showBaki && bakiName.trim().length > 0));

  function resetCart() {
    setLines([]);
    setDiscountText("");
    setRoundingMode("exact");
    setGaveText("");
    setBakiName("");
    setShowBaki(false);
    setPrescriptionRef("");
    setAllowInsufficient(false);
    setAllowLoose(false);
    setEditingSaleId(null);
    setHeldBillId(null);
    setSaleAttemptId(newId("sale"));
    setQuery("");
    searchRef.current?.focus();
  }

  function addProduct(product: Product) {
    const summary = stockSummaryByProduct.get(product.id);
    if (summary && summary.block) {
      setErrorText(
        summary.block === "expired_only"
          ? "মেয়াদ শেষ, বিক্রি হবে না — স্টক থেকে কোয়ারেন্টিনে পাঠান"
          : summary.block === "quarantine_only"
            ? "মেয়াদ জানা নেই (কোয়ারেন্টিন) — স্টক স্ক্রিনে মেয়াদ ঠিক করলে বিক্রি করা যাবে"
            : "স্টক নাই — আগে কেনা/শুরুর স্টক দিন",
      );
      return;
    }
    setAllowInsufficient(false);
    const unit: SaleUnit = product.piecesPerStrip > 1 ? "piece" : "base_unit";
    setLines((prev) => {
      const existing = prev.find(
        (l) => l.productId === product.id && l.unit === unit,
      );
      if (existing)
        return prev.map((l) =>
          l === existing ? { ...l, quantity: l.quantity + 1 } : l,
        );
      return [...prev, { productId: product.id, quantity: 1, unit }];
    });
    setMessage("");
    setErrorText("");
  }

  function updateLine(index: number, patch: Partial<CartLine>) {
    setAllowInsufficient(false);
    setLines((prev) =>
      prev
        .map((l, i) => (i === index ? { ...l, ...patch } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  async function handleDone() {
    if (!canDone || saving || !plan) return;
    if (!(await confirmCashGate({}))) return;
    const confirmReasons = saleConfirmationReasons(plan);
    if (confirmReasons.length > 0) {
      const parts: string[] = [];
      if (confirmReasons.includes("over_stock")) {
        const short = shortCartLines(products, batches, lines)
          .map(
            (l) =>
              `${l.productName}: বিক্রি ${l.requestedBaseUnits} পিস, স্টক ${l.availableBaseUnits} পিস`,
          )
          .join("\n");
        parts.push(
          tr(
            `স্টকের চেয়ে বেশি বিক্রি হচ্ছে। মোট বিল ${formatTaka(plan.totalPaisa)}। পরিমাণ ঠিক আছে তো?`,
          ) + (short ? `\n${short}` : ""),
        );
      }
      if (confirmReasons.includes("high_discount"))
        parts.push(
          tr(
            `ছাড় ${formatTaka(plan.discountPaisa)} — মোট দাম ${formatTaka(plan.subtotalPaisa)}, চূড়ান্ত বিল ${formatTaka(plan.totalPaisa)}। ছাড় ঠিক আছে তো?`,
          ),
        );
      const ok = await confirmDialog({
        title: "নিশ্চিত করুন",
        message: parts.join("\n"),
        confirmLabel: "হ্যাঁ, বিক্রি করুন",
        cancelLabel: "না, ফিরে যাই",
        tone: "danger",
      });
      if (!ok) return;
    }
    setSaving(true);
    setErrorText("");
    try {
      const result = await completeSale({
        saleId: saleAttemptId,
        lines,
        discount,
        roundingMode,
        customerGavePaisa: gavePaisa,
        bakiName: showBaki ? bakiName : null,
        prescriptionReference: prescriptionRef || null,
        allowInsufficientStock: allowInsufficient,
        allowLooseForSealedUnit: allowLoose,
        controlledConfirmed: Boolean(prescriptionRef.trim()),
        replaceSaleId: editingSaleId,
        heldBillId,
      });
      setMessage(
        tr(`বিক্রি সেভ হয়েছে মোট ${formatTaka(result.sale.totalPaisa)}`) +
          (result.sale.changePaisa > 0
            ? tr(`, ফেরত ${formatTaka(result.sale.changePaisa)}`)
            : "") +
          (result.sale.bakiPaisa > 0
            ? tr(`, বাকি ${formatTaka(result.sale.bakiPaisa)}`)
            : ""),
      );
      resetCart();
    } catch (e) {
      setErrorText(
        e instanceof SaleError || e instanceof Error ? e.message : "সেভ হয়নি",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleHold() {
    if (!plan || lines.length === 0) return;
    try {
      await holdBill({
        lines,
        discount,
        roundingMode,
        totalPaisa: plan.totalPaisa,
      });
      setMessage("বিল হোল্ড করা হয়েছে");
      resetCart();
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "হোল্ড হয়নি");
    }
  }

  function resumeHeld(bill: HeldBillRecord) {
    const parsed = parseHeldBill(bill);
    setLines(parsed.lines);
    setRoundingMode(parsed.roundingMode);
    if (parsed.discount?.mode === "taka") {
      setDiscountMode("taka");
      setDiscountText(String(parsed.discount.amountPaisa / 100));
    } else if (parsed.discount?.mode === "percent") {
      setDiscountMode("percent");
      setDiscountText(String(parsed.discount.percent));
    } else setDiscountText("");
    setHeldBillId(bill.id);
    setEditingSaleId(null);
    setSaleAttemptId(newId("sale"));
    setMessage("হোল্ড বিল ফিরিয়ে আনা হয়েছে");
  }

  async function handleUndoLast() {
    const last = data?.last;
    if (!last || saving) return;
    if (
      !(await confirmCashGate({ cashOutPaisa: last.sale.cashReceivedPaisa }))
    )
      return;
    const ok = await confirmDialog({
      title: "শেষ বিক্রি বাতিল করবেন?",
      message: `মোট ${formatTaka(last.sale.totalPaisa)} — স্টক ও টাকা ফিরে যাবে।`,
      confirmLabel: "হ্যাঁ, বাতিল করুন",
      cancelLabel: "না, ফিরে যাই",
      tone: "danger",
    });
    if (!ok) return;
    setSaving(true);
    try {
      await undoSale(last.sale.id);
      setMessage("শেষ বিক্রি বাতিল হয়েছে, স্টক ও টাকা ফিরেছে");
      if (editingSaleId === last.sale.id) resetCart();
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "বাতিল হয়নি");
    } finally {
      setSaving(false);
    }
  }

  function handleEditLast() {
    const last = data?.last;
    if (!last) return;
    if (last.hasReturns) {
      setErrorText(
        "এই বিক্রি থেকে ফেরত নেওয়া হয়েছে, তাই বাতিল/সংশোধন করা যাবে না",
      );
      return;
    }
    setLines(cartLinesFromSaleItems(last.items, products));
    setEditingSaleId(last.sale.id);
    setHeldBillId(null);
    setSaleAttemptId(newId("sale"));
    setGaveText("");
    // Restore the original discount/rounding/baki so saving the edit does
    // not silently raise the bill.
    if (last.sale.discountPaisa > 0) {
      setDiscountMode("taka");
      setDiscountText(String(last.sale.discountPaisa / 100));
    } else setDiscountText("");
    setRoundingMode(
      last.sale.roundingAdjustmentPaisa > 0
        ? "round_up"
        : last.sale.roundingAdjustmentPaisa < 0
          ? "round_down"
          : "exact",
    );
    setShowBaki(Boolean(last.sale.bakiName));
    setBakiName(last.sale.bakiName ?? "");
    setPrescriptionRef(last.sale.prescriptionReference ?? "");
    setMessage(
      "শেষ বিক্রি এডিট হচ্ছে — বিক্রি শেষ দিলে পুরনোটা বাতিল হয়ে নতুনটা সেভ হবে",
    );
  }

  // Ctrl+Enter = Done (laptop shortcut). handleDone itself guards
  // canDone/saving, so a stray shortcut can never double-save.
  useEffect(() => {
    const onDone = () => {
      void handleDone();
    };
    window.addEventListener(SALE_DONE_EVENT, onDone);
    return () => window.removeEventListener(SALE_DONE_EVENT, onDone);
  });

  const productById = new Map(products.map((p) => [p.id, p]));

  // On a phone the medicine list is long: when a medicine is added, bring the
  // cart into view so the shopkeeper sees it landed (no hunting by scrolling).
  const cartRef = useRef<HTMLElement>(null);
  const prevLineCount = useRef(0);
  useEffect(() => {
    if (lines.length > prevLineCount.current && window.innerWidth < 1024) {
      cartRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    prevLineCount.current = lines.length;
  }, [lines.length]);

  return (
    <div className={`space-y-4 ${lines.length > 0 ? "pb-44 lg:pb-0" : ""}`}>
      <ScreenHeader
        title="বিক্রি"
        subtitle="নগদ বিক্রি • পিস / স্ট্রিপ / বক্স"
        onBack={onBack}
      />
      <button
        type="button"
        onClick={() => setShowReturn((v) => !v)}
        className="min-h-12 rounded-xl border border-line bg-card px-4 text-lg font-bold text-ink2"
      >
        {showReturn ? "ফেরত বন্ধ করুন" : "গ্রাহক ফেরত দিতে এসেছে"}
      </button>
      {showReturn ? (
        <CustomerReturnPanel onClose={() => setShowReturn(false)} />
      ) : null}
      {editingSaleId ? (
        <p className="rounded-xl bg-warnbg p-3 font-bold text-warnink">
          শেষ বিক্রি এডিট মোডে আছে
          <button type="button" className="ml-3 underline" onClick={resetCart}>
            এডিট বাতিল
          </button>
        </p>
      ) : null}

      <MedicineSearchField
        value={query}
        onChange={setQuery}
        inputRef={searchRef}
      />

      {!query.trim() && recentProducts.length > 0 ? (
        <div>
          <p className="mb-2 text-base font-bold text-ink2">সাম্প্রতিক ওষুধ</p>
          <div className="flex flex-wrap gap-2">
            {recentProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addProduct(p)}
                className={`${chipCls} ${
                  expiredBadgeByProduct.get(p.id)
                    ? "border-dangerink bg-dangerbg text-dangerink"
                    : "border-accent bg-accentsoft text-accentdark"
                }`}
              >
                {p.brandName} {p.strength}
                {expiredBadgeByProduct.get(p.id) ? (
                  <span className="ml-2 rounded bg-dangerink px-2 py-0.5 text-base font-bold text-white">
                    মেয়াদ শেষ
                  </span>
                ) : (stockSummaryByProduct.get(p.id)?.quarantinedBaseUnits ??
                    0) > 0 &&
                  (stockSummaryByProduct.get(p.id)?.sellableBaseUnits ?? 0) ===
                    0 ? (
                  <span className="ml-2 rounded bg-warnbg px-2 py-0.5 text-base font-bold text-warnink">
                    কোয়ারেন্টিন
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {query.trim() ? (
        <div className="space-y-2">
          {results.map((p) => {
            const stock = stockByProduct.get(p.id) ?? 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => addProduct(p)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-card p-3 text-left active:bg-accentsoft"
              >
                <span>
                  <span className="font-bold">
                    {p.brandName} {p.strength} {p.dosageForm}
                  </span>
                  {p.isDemo ? (
                    <span className="ml-2 rounded bg-warnbg px-2 py-0.5 text-base font-bold text-warnink">
                      ডেমো
                    </span>
                  ) : null}
                  {p.isAntibiotic ? (
                    <span className="ml-2 rounded bg-dangerbg px-2 py-0.5 text-base font-bold text-dangerink">
                      অ্যান্টিবায়োটিক
                    </span>
                  ) : null}
                  {p.isControlled ? (
                    <span className="ml-2 rounded bg-dangerink px-2 py-0.5 text-base font-bold text-white">
                      নিয়ন্ত্রিত
                    </span>
                  ) : null}
                  {expiredBadgeByProduct.get(p.id) ? (
                    <span className="ml-2 rounded bg-dangerink px-2 py-0.5 text-base font-bold text-white">
                      {expiredBadgeByProduct.get(p.id) === "expired_only"
                        ? "মেয়াদ শেষ, বিক্রি হবে না"
                        : "কিছু স্টকের মেয়াদ শেষ"}
                    </span>
                  ) : null}
                  {(stockSummaryByProduct.get(p.id)?.quarantinedBaseUnits ??
                    0) > 0 ? (
                    <span className="ml-2 rounded bg-warnbg px-2 py-0.5 text-base font-bold text-warnink">
                      {(stockSummaryByProduct.get(p.id)?.sellableBaseUnits ??
                        0) > 0
                        ? "কিছু স্টক কোয়ারেন্টিনে (মেয়াদ জানা নেই)"
                        : "কোয়ারেন্টিন — মেয়াদ জানা নেই, বিক্রি হবে না"}
                    </span>
                  ) : null}
                  <span className="block text-base text-ink2">
                    {p.genericName} • {p.company}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-bold text-accentdark tabular-nums">
                    {formatTaka(
                      p.defaultMrpPerStripPaisa ?? p.defaultMrpPerBaseUnitPaisa,
                    )}
                    {p.piecesPerStrip > 1 ? "/স্ট্রিপ" : ""}
                  </span>
                  {p.piecesPerStrip > 1 ? (
                    <span className="block text-base text-ink2 tabular-nums">
                      পিস {formatTaka(calculatePiecePricePaisa(p.defaultMrpPerStripPaisa, p.defaultMrpPerBaseUnitPaisa, p.piecesPerStrip))}
                    </span>
                  ) : null}
                  <span
                    className={`text-base font-bold tabular-nums ${stock > 0 ? "text-ink2" : "text-dangerink"}`}
                  >
                    {stock > 0
                      ? formatStockDisplay(
                          stock,
                          looseByProduct.get(p.id) ?? 0,
                          p.piecesPerStrip,
                          p.baseUnit,
                        ).label
                      : stockSummaryByProduct.get(p.id)?.block ===
                          "expired_only"
                        ? "মেয়াদ শেষ"
                        : stockSummaryByProduct.get(p.id)?.block ===
                            "quarantine_only"
                          ? "কোয়ারেন্টিনে আছে"
                          : "স্টক নাই"}
                  </span>
                </span>
              </button>
            );
          })}
          {results.length === 0 ? (
            <AddMedicineMini
              initialName={query.trim()}
              onCreated={(product) => {
                addProduct(product);
                setQuery("");
                setMessage(
                  "নতুন ওষুধ যোগ হয়েছে। স্টক না থাকলে বিক্রি আটকালে স্টক স্ক্রিন থেকে পরিমাণ ঠিক করুন।",
                );
              }}
            />
          ) : null}
        </div>
      ) : null}

      {(data?.held.length ?? 0) > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-warnbg p-3">
          <h3 className="font-bold text-warnink">
            হোল্ড বিল ({data!.held.length})
          </h3>
          <div className="mt-2 space-y-2">
            {data!.held.map((bill) => (
              <div
                key={bill.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-card p-2"
              >
                <span className="text-base font-bold tabular-nums">
                  {bill.itemCount} আইটেম • {formatTaka(bill.totalPaisa)}
                  {new Date(bill.createdAt).toDateString() !==
                  new Date().toDateString() ? (
                    <span className="ml-2 text-dangerink">আগের দিনের বিল</span>
                  ) : null}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => resumeHeld(bill)}
                    className={`${chipCls} border-accent bg-accent text-white`}
                  >
                    ফিরিয়ে আনুন
                  </button>
                  <button
                    type="button"
                    aria-label="হোল্ড বিল মুছুন"
                    onClick={() => void deleteHeldBill(bill.id)}
                    className={`${chipCls} border-line bg-card text-dangerink`}
                  >
                    <Trash2 className="h-6 w-6" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section
          ref={cartRef}
          className="scroll-mt-36 space-y-3 sm:scroll-mt-24 rounded-2xl border border-line bg-card p-4 lg:col-span-7"
        >
          <h3 className="text-lg font-bold">
            কার্ট{lines.length > 0 ? ` (${lines.length})` : ""}
          </h3>
          {lines.length === 0 ? (
            <p className="rounded-xl bg-raised p-4 text-center font-semibold text-ink2">
              ওষুধ খুঁজে ট্যাপ করুন, তারপর পরিমাণ বেছে নিন
            </p>
          ) : null}
          {lines.map((line, index) => {
            const p = productById.get(line.productId);
            if (!p) return null;
            const stock = stockByProduct.get(p.id) ?? 0;
            const quick: { label: string; quantity: number; unit: SaleUnit }[] =
              p.piecesPerStrip > 1
                ? [
                    { label: "১ পিস", quantity: 1, unit: "piece" },
                    { label: "২ পিস", quantity: 2, unit: "piece" },
                    { label: "৩ পিস", quantity: 3, unit: "piece" },
                    { label: "৫ পিস", quantity: 5, unit: "piece" },
                    { label: "১ স্ট্রিপ", quantity: 1, unit: "strip" },
                  ]
                : [1, 2, 3, 5].map((q) => ({
                    label: `${q}`,
                    quantity: q,
                    unit: "base_unit" as SaleUnit,
                  }));
            return (
              <div
                key={`${line.productId}-${line.unit}-${index}`}
                className="space-y-2 rounded-xl border border-line p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">
                      {p.brandName} {p.strength} {p.dosageForm}
                      {p.isAntibiotic ? (
                        <span className="ml-2 rounded bg-dangerbg px-2 py-0.5 text-base font-bold text-dangerink">
                          অ্যান্টিবায়োটিক
                        </span>
                      ) : null}
                      {p.isPrescriptionOnly ? (
                        <span className="ml-2 rounded bg-warnbg px-2 py-0.5 text-base font-bold text-warnink">
                          প্রেসক্রিপশন লাগবে
                        </span>
                      ) : null}
                    </p>
                    <p className="text-base text-ink2 tabular-nums">
                      স্টক:{" "}
                      {
                        formatStockDisplay(
                          stock,
                          looseByProduct.get(p.id) ?? 0,
                          p.piecesPerStrip,
                          p.baseUnit,
                        ).label
                      }
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="লাইন মুছুন"
                    onClick={() => updateLine(index, { quantity: 0 })}
                    className="grid min-h-12 min-w-12 place-items-center rounded-lg border-2 border-line text-dangerink"
                  >
                    <Trash2 className="h-6 w-6" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {quick.map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() =>
                        updateLine(index, {
                          quantity: btn.quantity,
                          unit: btn.unit,
                        })
                      }
                      className={`${chipCls} ${
                        line.quantity === btn.quantity && line.unit === btn.unit
                          ? "border-accent bg-accent text-white"
                          : "border-line bg-card text-ink"
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="কমান"
                      className={`${chipCls} min-w-14 border-line bg-card px-3 text-2xl`}
                      onClick={() =>
                        updateLine(index, { quantity: line.quantity - 1 })
                      }
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={line.quantity}
                      aria-label="পরিমাণ"
                      onChange={(e) =>
                        updateLine(index, {
                          quantity: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="min-h-14 w-full min-w-0 flex-1 rounded-xl border-2 border-line px-2 text-center text-2xl font-bold tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label="বাড়ান"
                      className={`${chipCls} min-w-14 border-line bg-card px-3 text-2xl`}
                      onClick={() =>
                        updateLine(index, { quantity: line.quantity + 1 })
                      }
                    >
                      +
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                  <select
                    value={line.unit}
                    aria-label="একক"
                    onChange={(e) =>
                      updateLine(index, { unit: e.target.value as SaleUnit })
                    }
                    className="min-h-12 min-w-28 rounded-xl border border-line bg-card px-3 font-bold"
                  >
                    {p.piecesPerStrip > 1 ? (
                      <>
                        <option value="piece">পিস</option>
                        <option value="strip">স্ট্রিপ</option>
                        <option value="box">বক্স</option>
                      </>
                    ) : (
                      <option value="base_unit">{p.baseUnit}</option>
                    )}
                  </select>
                  <p className="flex items-center justify-end text-2xl font-bold text-accentdark tabular-nums">
                    {plan
                      ? formatTaka(
                          plan.items
                            .filter(
                              (i) =>
                                i.productId === p.id && i.soldAs === line.unit,
                            )
                            .reduce((s, i) => s + i.lineTotalPaisa, 0),
                        )
                      : formatTaka(estimateCartLinePaisa(p, line))}
                  </p>
                  </div>
                </div>
              </div>
            );
          })}

          {!preview.ok && lines.length > 0 ? (
            <div className="rounded-xl bg-warnbg p-3 font-bold text-warnink">
              <p>{preview.messageBangla}</p>
              {preview.reason === "INSUFFICIENT_STOCK" ||
              preview.reason === "NO_STOCK" ? (
                <button
                  type="button"
                  onClick={async () => {
                    const detail = shortCartLines(products, batches, lines)
                      .map(
                        (l) =>
                          `${l.productName}: ${tr("বিক্রি")} ${l.requestedBaseUnits} ${tr("পিস")}, ${tr("স্টক")} ${l.availableBaseUnits} ${tr("পিস")}`,
                      )
                      .join("\n");
                    const ok = await confirmDialog({
                      title: "স্টকের চেয়ে বেশি বিক্রি?",
                      message:
                        preview.messageBangla +
                        (detail ? `\n${detail}` : "") +
                        "\n" +
                        tr("পরিমাণ ভুল হলে আগে ঠিক করুন।"),
                      confirmLabel: "তবুও বিক্রি",
                      cancelLabel: "না, ফিরে যাই",
                      tone: "danger",
                    });
                    if (ok) setAllowInsufficient(true);
                  }}
                  className={`${chipCls} mt-2 border-warnink bg-warnink text-white`}
                >
                  তবুও বিক্রি
                </button>
              ) : null}
              {preview.reason === "CONFIRM_LOOSE_FOR_STRIP" ? (
                <button
                  type="button"
                  onClick={() => setAllowLoose(true)}
                  className={`${chipCls} mt-2 border-warnink bg-warnink text-white`}
                >
                  খোলা পিস দিয়ে বিক্রি
                </button>
              ) : null}
            </div>
          ) : null}

          {cartFlags.anti || cartFlags.rx || cartFlags.controlled ? (
            <div
              className={`space-y-2 rounded-xl p-3 ${
                cartFlags.controlled
                  ? prescriptionRef.trim()
                    ? "bg-warnbg"
                    : "border-2 border-dangerink bg-dangerbg"
                  : "bg-warnbg"
              }`}
            >
              <p
                className={`font-bold ${cartFlags.controlled && !prescriptionRef.trim() ? "text-dangerink" : "text-warnink"}`}
              >
                {cartFlags.controlled
                  ? "নিয়ন্ত্রিত ওষুধ — প্রেসক্রিপশন নম্বর বা বিক্রির কারণ লিখতেই হবে। আলাদা রেজিস্টারে এন্ট্রি হবে।"
                  : "অ্যান্টিবায়োটিক / প্রেসক্রিপশন লাগবে — রেজিস্টারে এন্ট্রি হবে"}
              </p>
              <input
                value={prescriptionRef}
                onChange={(e) => setPrescriptionRef(e.target.value)}
                placeholder={
                  cartFlags.controlled
                    ? "প্রেসক্রিপশন নম্বর / কারণ (বাধ্যতামূলক)"
                    : "প্রেসক্রিপশন রেফারেন্স (ঐচ্ছিক)"
                }
                className={inputCls}
              />
            </div>
          ) : null}

          {data?.last ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3">
              <span className="text-base font-bold tabular-nums">
                শেষ বিক্রি: {formatTaka(data.last.sale.totalPaisa)} (
                {data.last.items.length} লাইন)
              </span>
              <button
                type="button"
                onClick={handleEditLast}
                disabled={saving || data.last.hasReturns}
                className={`${chipCls} border-line bg-card disabled:opacity-40`}
              >
                শেষ বিক্রি এডিট
              </button>
              <button
                type="button"
                onClick={() => void handleUndoLast()}
                disabled={saving || data.last.hasReturns}
                className={`${chipCls} flex items-center gap-1 border-line bg-card text-dangerink disabled:opacity-40`}
              >
                <RotateCcw className="h-4 w-4" /> শেষ বিক্রি বাতিল
              </button>
              <button
                type="button"
                onClick={() => setShowReceipt(true)}
                className={`${chipCls} flex items-center gap-1 border-line bg-card`}
              >
                <Printer className="h-4 w-4" /> রসিদ দেখুন / প্রিন্ট
              </button>
              {data.last.hasReturns ? (
                <span className="text-base font-bold text-warnink">
                  ফেরত নেওয়া হয়েছে — এডিট/বাতিল করা যাবে না
                </span>
              ) : null}
            </div>
          ) : null}

          {(data?.register.length ?? 0) > 0 ? (
            <div className="rounded-xl bg-raised p-3 text-base">
              <p className="font-bold">অ্যান্টিবায়োটিক রেজিস্টার (সাম্প্রতিক)</p>
              {data!.register.map((entry) => (
                <p key={entry.id} className="mt-1 tabular-nums text-ink2">
                  {entry.businessDate} • {entry.productNameSnapshot} •{" "}
                  {entry.quantityBaseUnits} পিস • {formatTaka(entry.totalPaisa)}
                  {entry.prescriptionReference
                    ? ` • Rx: ${entry.prescriptionReference}`
                    : ""}
                </p>
              ))}
            </div>
          ) : null}
        </section>

        <section className="space-y-4 rounded-2xl border border-line bg-card p-4 lg:col-span-5">
          <h3 className="text-lg font-bold">নগদ হিসাব</h3>
          <div className="space-y-2 rounded-xl bg-raised p-3 text-base">
            <div className="flex justify-between">
              <span className="text-ink2">মোট দাম</span>
              <span className="font-bold tabular-nums">
                {formatTaka(plan?.subtotalPaisa ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink2">ছাড়</span>
              <span className="font-bold tabular-nums">
                −{formatTaka(plan?.discountPaisa ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink2">রাউন্ডিং সমন্বয়</span>
              <span className="font-bold tabular-nums">
                {(plan?.roundingAdjustmentPaisa ?? 0) >= 0 ? "+" : ""}
                {formatTaka(plan?.roundingAdjustmentPaisa ?? 0)}
              </span>
            </div>
            <div className="flex items-baseline justify-between border-t-2 border-line pt-3 text-xl font-bold">
              <span>চূড়ান্ত বিল</span>
              <span className="text-4xl font-bold text-ink tabular-nums">
                {formatTaka(totalPaisa)}
              </span>
            </div>
          </div>
          {plan?.highDiscountWarning ? (
            <p className="font-bold text-warnink">ছাড় ২০% এর বেশি</p>
          ) : null}
          {plan?.stockMismatch ? (
            <p className="font-bold text-warnink">
              স্টক মিলছে না — পরে ঠিক করতে হবে
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-base font-bold text-ink2">
              ছাড়
              <input
                value={discountText}
                onChange={(e) => setDiscountText(e.target.value)}
                inputMode="decimal"
                placeholder="0"
                className={inputCls}
              />
            </label>
            <div>
              <span className="text-base font-bold text-ink2">ছাড়ের ধরন</span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["taka", "টাকা"],
                    ["percent", "%"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDiscountMode(mode)}
                    className={`${chipCls} flex-1 ${discountMode === mode ? "border-accent bg-accentsoft text-accentdark" : "border-line bg-card"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-base font-bold text-ink2">রাউন্ডিং</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["exact", "সঠিক"],
                  ["round_down", "কম টাকা"],
                  ["round_up", "বেশি টাকা"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRoundingMode(mode)}
                  className={`${chipCls} ${roundingMode === mode ? "border-accent bg-accentsoft text-accentdark" : "border-line bg-card"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-base font-bold text-ink2">
            ক্রেতা দিলেন (টাকা)
            <input
              value={gaveText}
              onChange={(e) => setGaveText(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              className={`${inputCls} text-lg`}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setGaveText(String(totalPaisa / 100))}
              className={`${chipCls} border-accent bg-accentsoft text-accentdark`}
            >
              ঠিক টাকা
            </button>
            {[10, 20, 50, 100, 500].map((note) => (
              <button
                key={note}
                type="button"
                onClick={() => setGaveText(String(note))}
                className={`${chipCls} border-line bg-card tabular-nums`}
              >
                ৳{note}
              </button>
            ))}
          </div>

          <div
            className={`rounded-xl p-3 ${shortfallPaisa > 0 && lines.length > 0 ? "bg-dangerbg" : "bg-accentsoft"}`}
          >
            {shortfallPaisa > 0 && lines.length > 0 ? (
              <p className="text-2xl font-bold text-dangerink tabular-nums">
                আরো টাকা লাগবে {formatTaka(shortfallPaisa)}
              </p>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-xl font-bold text-accentdark">
                  ফেরত দেবেন
                </span>
                <span className="text-4xl font-bold text-accentdark tabular-nums">
                  {formatTaka(changePaisa)}
                </span>
              </div>
            )}
          </div>

          {shortfallPaisa > 0 ? (
            <div className="space-y-2">
              <label className="flex min-h-12 items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={showBaki}
                  onChange={(e) => setShowBaki(e.target.checked)}
                />
                বাকি নোট (কদাচিৎ)
              </label>
              {showBaki ? (
                <input
                  value={bakiName}
                  onChange={(e) => setBakiName(e.target.value)}
                  placeholder="বাকির নাম লিখুন"
                  className={inputCls}
                />
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleHold()}
              disabled={!plan || lines.length === 0 || saving}
              className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-warnink bg-card font-bold text-warnink disabled:opacity-40"
            >
              <PauseCircle className="h-5 w-5" /> হোল্ড
            </button>
            <button
              type="button"
              onClick={() => void handleDone()}
              disabled={!canDone}
              className="min-h-16 rounded-2xl bg-accent text-2xl font-bold text-white transition-colors hover:bg-accentdark active:scale-[0.99] disabled:opacity-40"
            >
              {saving ? "সেভ হচ্ছে…" : "বিক্রি শেষ"}
            </button>
          </div>
        </section>
      </div>
      {lines.length > 0 ? (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 border-t-2 border-accent bg-card px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-ink2">
                {shortfallPaisa > 0 ? "আরো লাগবে" : "মোট বিল"}
              </p>
              <p className="truncate text-3xl font-bold leading-tight text-ink tabular-nums">
                {shortfallPaisa > 0
                  ? formatTaka(shortfallPaisa)
                  : formatTaka(totalPaisa)}
              </p>
              {changePaisa > 0 ? (
                <p className="text-base font-bold text-accentdark tabular-nums">
                  ফেরত দেবেন {formatTaka(changePaisa)}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void handleDone()}
              disabled={!canDone}
              className="min-h-16 shrink-0 rounded-2xl bg-accent px-6 text-xl font-bold text-white active:scale-[0.98] disabled:opacity-40"
            >
              {saving ? "সেভ হচ্ছে…" : "বিক্রি শেষ"}
            </button>
          </div>
        </div>
      ) : null}
      {showReceipt && data?.last ? (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[70] flex touch-none items-center justify-center overflow-hidden overscroll-contain bg-black/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          onClick={() => setShowReceipt(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="রসিদ"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[calc(100dvh-1.5rem-env(safe-area-inset-bottom))] min-h-0 w-full max-w-md touch-pan-y flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-card p-5 [-webkit-overflow-scrolling:touch]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-bold">রসিদ</h3>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setShowReceipt(false)}
                className="grid min-h-12 min-w-12 place-items-center rounded-xl border-2 border-line text-xl font-bold"
              >
                ×
              </button>
            </div>
            <div className="space-y-1 text-lg tabular-nums">
              {data.last.items.map((item) => (
                <div key={item.id} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {item.productNameSnapshot} × {item.quantityBaseUnits}
                  </span>
                  <span className="font-bold">{formatTaka(item.lineTotalPaisa)}</span>
                </div>
              ))}
              {data.last.sale.discountPaisa > 0 ? (
                <div className="flex justify-between gap-2">
                  <span>ছাড়</span>
                  <span>−{formatTaka(data.last.sale.discountPaisa)}</span>
                </div>
              ) : null}
              <div className="flex justify-between gap-2 border-t-2 border-line pt-2 text-xl font-bold">
                <span>মোট</span>
                <span>{formatTaka(data.last.sale.totalPaisa)}</span>
              </div>
              {data.last.sale.changePaisa > 0 ? (
                <div className="flex justify-between gap-2">
                  <span>ফেরত</span>
                  <span>{formatTaka(data.last.sale.changePaisa)}</span>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-14 rounded-xl bg-accent text-lg font-bold text-white"
            >
              প্রিন্ট করুন
            </button>
            <button
              type="button"
              onClick={() => setShowReceipt(false)}
              className="min-h-14 rounded-xl border-2 border-line bg-card text-lg font-bold"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
        </ModalPortal>
      ) : null}
      {data?.last ? (
        <ReceiptPrint sale={data.last.sale} items={data.last.items} />
      ) : null}
    </div>
  );
}
