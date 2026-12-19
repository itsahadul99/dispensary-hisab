import { Collapsible } from "../../ui/Collapsible";
import { confirmDialog } from "../../ui/dialogs";
import { confirmCashGate } from "../../ui/cashGate";
import { summarizeProductStock } from "../../domain/expiry";
import { toast } from "../../ui/toast";
import { dateLocale } from "../../i18n";
import { tr } from "../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { setDirty } from "../../app/dirtyGuard";
import {
  ClipboardList,
  PauseCircle,
  Trash2,
  Truck,
  UserCheck,
} from "lucide-react";
import { ScreenHeader } from "../../components/StatusBadge";
import { MedicineSearchField } from "../../components/MedicineSearchField";
import { useMedicineEditor } from "../../components/useMedicineEditor";
import { listStockRows } from "../../db/repositories";
import { db, newId, type PurchaseRecord } from "../../db/database";
import {
  addShoppingListItem,
  completePendingPurchase,
  completePurchase,
  getRecentPurchaseProductIds,
  listPendingPurchases,
  listShoppingList,
  listSuppliersByRecent,
  PurchaseError,
} from "../../db/purchaseService";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka, takaToPaisa } from "../../domain/money";
import {
  planPurchase,
  type PurchaseLineInput,
  type PurchaseSourceType,
} from "../../domain/purchasePlan";
import { searchProducts } from "../../domain/search";
import { MemoPhotoField } from "../../components/MemoPhotoField";
import { AddMedicineMini } from "../stock/AddMedicineMini";
import type { Product, PurchaseUnit } from "../../domain/types";
import { formatStockDisplay } from "../../domain/units";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold tabular-nums";
const chipCls =
  "min-h-14 rounded-xl border-2 px-4 text-lg font-bold transition-colors active:scale-[0.98]";

interface DraftLine {
  productId: string;
  quantity: string;
  unit: PurchaseUnit;
  freeQuantity: string;
  costTaka: string;
  expiryYearMonth: string;
  batchNumber: string;
  shoppingItemId: string | null;
}

function parseTaka(text: string): number {
  try {
    return Math.max(0, takaToPaisa(text || "0"));
  } catch {
    return 0;
  }
}
function parseQty(text: string): number {
  const value = Number.parseInt(text || "0", 10);
  return Number.isFinite(value) ? value : 0;
}

export function PurchaseShellView({ onBack }: { onBack: () => void }) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<PurchaseSourceType>("sr_delivery");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [billTaka, setBillTaka] = useState("");
  const [billTouched, setBillTouched] = useState(false);
  const [paidTaka, setPaidTaka] = useState("");
  const [transportTaka, setTransportTaka] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [memoPhoto, setMemoPhoto] = useState<string | null>(null);
  const [pendingPurchase, setPendingPurchase] = useState<PurchaseRecord | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [errorText, setErrorText] = useState("");
  const [attemptId, setAttemptId] = useState(() => newId("purchase"));

  // Results appear as a toast: visible wherever the page is scrolled to.
  useEffect(() => {
    if (message) {
      toast(message, "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [message]);
  useEffect(() => {
    if (errorText) toast(errorText, "error");
  }, [errorText]);

  useEffect(() => {
    setDirty("purchase", lines.length > 0);
    return () => setDirty("purchase", false);
  }, [lines.length]);
  const editor = useMedicineEditor();

  const { data } = useLiveData(async () => {
    const [products, batches, suppliers, pending, shopping, recentIds, stockRows] =
      await Promise.all([
        db.products.toArray(),
        db.batches.toArray(),
        listSuppliersByRecent(),
        listPendingPurchases(),
        listShoppingList(),
        getRecentPurchaseProductIds(8),
        listStockRows(),
      ]);
    return { products, batches, suppliers, pending, shopping, recentIds, stockRows };
  });

  const products = data?.products ?? [];
  const batches = data?.batches ?? [];
  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products)
      map.set(
        product.id,
        summarizeProductStock(batches.filter((b) => b.productId === product.id))
          .sellableBaseUnits,
      );
    return map;
  }, [products, batches]);
  const looseByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products)
      map.set(
        product.id,
        summarizeProductStock(batches.filter((b) => b.productId === product.id))
          .looseSellableBaseUnits,
      );
    return map;
  }, [products, batches]);
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const supplierById = useMemo(
    () => new Map((data?.suppliers ?? []).map((s) => [s.id, s])),
    [data?.suppliers],
  );

  const results = useMemo(
    () =>
      query.trim() ? searchProducts(products, query, stockByProduct, 8) : [],
    [products, query, stockByProduct],
  );
  const recentProducts = useMemo(
    () =>
      (data?.recentIds ?? [])
        .map((id) => productById.get(id))
        .filter(Boolean) as Product[],
    [data?.recentIds, productById],
  );

  const lineInputs: PurchaseLineInput[] = lines.map((l) => ({
    productId: l.productId,
    quantity: parseQty(l.quantity),
    unit: l.unit,
    freeQuantity: parseQty(l.freeQuantity),
    freeUnit: l.unit,
    lineTotalCostPaisa: parseTaka(l.costTaka),
    expiryYearMonth: l.expiryYearMonth,
    batchNumber: l.batchNumber || null,
  }));
  const lineTotalPaisa = lineInputs.reduce(
    (s, l) => s + l.lineTotalCostPaisa,
    0,
  );
  const billPaisa = billTouched ? parseTaka(billTaka) : lineTotalPaisa;
  const paidPaisa = parseTaka(paidTaka);
  const duePaisa = billPaisa - paidPaisa;
  const hasSupplier = Boolean(
    supplierId || newSupplierName.trim() || pendingPurchase?.supplierId,
  );

  const preview = useMemo(
    () =>
      lines.length > 0
        ? planPurchase(products, lineInputs, {
            sourceType: pendingPurchase?.sourceType ?? mode,
            // A typed new-supplier name counts as a supplier for validation.
            supplierId:
              supplierId ??
              (newSupplierName.trim()
                ? "new-supplier"
                : (pendingPurchase?.supplierId ?? null)),
            totalBillPaisa: billPaisa,
            cashPaidPaisa: paidPaisa,
            transportExpensePaisa:
              mode === "self_purchase" ? parseTaka(transportTaka) : 0,
            invoiceNumber: invoiceNumber || null,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      products,
      JSON.stringify(lineInputs),
      mode,
      supplierId,
      newSupplierName,
      billPaisa,
      paidPaisa,
      transportTaka,
      invoiceNumber,
      pendingPurchase,
    ],
  );
  const plan = preview?.ok ? preview.plan : null;
  const previewError = preview && !preview.ok ? preview.messageBangla : "";

  function resetForm() {
    setLines([]);
    setSupplierId(null);
    setNewSupplierName("");
    setBillTaka("");
    setBillTouched(false);
    setPaidTaka("");
    setTransportTaka("");
    setInvoiceNumber("");
    setMemoPhoto(null);
    setPendingPurchase(null);
    setAttemptId(newId("purchase"));
    setQuery("");
    searchRef.current?.focus();
  }

  function addProduct(
    product: Product,
    shoppingItemId: string | null = null,
    suggestedStrips: number | null = null,
  ) {
    setLines((prev) => [
      ...prev,
      {
        productId: product.id,
        quantity: String(suggestedStrips ?? 1),
        unit: product.piecesPerStrip > 1 ? "strip" : product.baseUnit,
        freeQuantity: "",
        costTaka: "",
        expiryYearMonth: "",
        batchNumber: "",
        shoppingItemId,
      },
    ]);
    setMessage("");
    setErrorText("");
  }

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    );
  }


  /** Warn before cash-out drives the drawer negative or becomes advance. */
  async function confirmCashOut(): Promise<boolean> {
    const transport = mode === "self_purchase" ? parseTaka(transportTaka) : 0;
    // Completing a pending purchase: cash already left the drawer at
    // quick-receive time; only any extra paid now is new cash-out, but the
    // advance check uses the total paid against the bill.
    const alreadyPaid = pendingPurchase?.cashPaidPaisa ?? 0;
    const cashOut = Math.max(0, paidPaisa - alreadyPaid) + transport;
    return confirmCashGate({
      cashOutPaisa: cashOut,
      billPaisa,
      paidTotalPaisa: paidPaisa,
    });
  }

  async function handleDone() {
    if (saving || lines.length === 0) return;
    const zeroLines = lineInputs.filter((l) => l.lineTotalCostPaisa === 0);
    if (zeroLines.length > 0) {
      const ok = await confirmDialog({
        title: "দাম ০ টাকা?",
        message:
          "কোনো ওষুধের দাম দেওয়া হয়নি। ফ্রি/স্যাম্পল হলে সেভ করুন — স্টক ০ দামে ঢুকবে, লাভের হিসাব ঠিক থাকবে না। দাম জানা থাকলে ফিরে গিয়ে দাম দিন।",
        confirmLabel: "ফ্রি হিসেবে সেভ করুন",
        cancelLabel: "না, দাম দেব",
        tone: "danger",
      });
      if (!ok) return;
      if (!hasSupplier) {
        setErrorText(
          "ফ্রি ওষুধের জন্য সরবরাহকারীর নাম দিন — পরে ইতিহাস ও ফেরতে লাগবে",
        );
        return;
      }
    }
    if (!(await confirmCashOut())) return;
    setSaving(true);
    setErrorText("");
    try {
      const boughtShoppingItemIds = lines
        .map((l) => l.shoppingItemId)
        .filter(Boolean) as string[];
      const result = pendingPurchase
        ? await completePendingPurchase({
            purchaseId: pendingPurchase.id,
            lines: lineInputs,
            totalBillPaisa: billPaisa,
            cashPaidPaisa: paidPaisa,
            invoiceNumber: invoiceNumber || null,
            memoPhotoDataUrl: memoPhoto,
            boughtShoppingItemIds,
          })
        : await completePurchase({
            purchaseId: attemptId,
            sourceType: mode,
            supplierId,
            newSupplierName: supplierId ? null : newSupplierName,
            lines: lineInputs,
            totalBillPaisa: billPaisa,
            cashPaidPaisa: paidPaisa,
            transportExpensePaisa:
              mode === "self_purchase" ? parseTaka(transportTaka) : 0,
            invoiceNumber: invoiceNumber || null,
            memoPhotoDataUrl: memoPhoto,
            boughtShoppingItemIds,
          });
      setMessage(
        tr(`কেনা সেভ হয়েছে বিল ${formatTaka(result.purchase.totalBillPaisa)}, `) +
          tr(`নগদ ${formatTaka(result.purchase.cashPaidPaisa)}`) +
          (result.purchase.duePaisa > 0
            ? tr(`, বাকি ${formatTaka(result.purchase.duePaisa)}`)
            : "") +
          (result.purchase.duePaisa < 0
            ? tr(`, অগ্রিম ${formatTaka(-result.purchase.duePaisa)}`)
            : ""),
      );
      resetForm();
    } catch (e) {
      setErrorText(
        e instanceof PurchaseError || e instanceof Error
          ? e.message
          : "সেভ হয়নি",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickReceive() {
    if (saving) return;
    if (!hasSupplier) {
      setErrorText("দ্রুত রিসিভে সরবরাহকারী লাগবে");
      return;
    }
    if (billPaisa <= 0) {
      setErrorText("মোট বিল দিন");
      return;
    }
    if (!(await confirmCashOut())) return;
    setSaving(true);
    setErrorText("");
    try {
      const result = await completePurchase({
        purchaseId: attemptId,
        sourceType: "sr_delivery",
        supplierId,
        newSupplierName: supplierId ? null : newSupplierName,
        lines: [],
        totalBillPaisa: billPaisa,
        cashPaidPaisa: paidPaisa,
        invoiceNumber: invoiceNumber || null,
        memoPhotoDataUrl: memoPhoto,
        pendingEntry: true,
      });
      setMessage(
        tr(`দ্রুত রিসিভ সেভ হয়েছে ⏳ বিল ${formatTaka(result.purchase.totalBillPaisa)}`) +
          (result.purchase.duePaisa > 0
            ? tr(`, বাকি ${formatTaka(result.purchase.duePaisa)}`)
            : "") +
          tr(" — লাইন এন্ট্রি বাকি, স্টক এখনো বাড়ে নাই"),
      );
      resetForm();
    } catch (e) {
      setErrorText(e instanceof Error ? e.message : "সেভ হয়নি");
    } finally {
      setSaving(false);
    }
  }

  function resumePending(purchase: PurchaseRecord) {
    setPendingPurchase(purchase);
    setMode(purchase.sourceType);
    setSupplierId(purchase.supplierId);
    setNewSupplierName("");
    setBillTaka(String(purchase.totalBillPaisa / 100));
    setBillTouched(true);
    setPaidTaka(String(purchase.cashPaidPaisa / 100));
    setInvoiceNumber(purchase.invoiceNumber ?? "");
    setMemoPhoto(purchase.memoPhotoDataUrl ?? null);
    setLines([]);
    setMessage("");
    setErrorText("");
    searchRef.current?.focus();
  }

  const unitOptions = (
    product: Product,
  ): { value: PurchaseUnit; label: string }[] =>
    product.piecesPerStrip > 1
      ? [
          { value: "strip", label: "স্ট্রিপ" },
          { value: "box", label: "বক্স" },
          { value: "piece", label: "পিস" },
        ]
      : [{ value: product.baseUnit, label: product.baseUnit === "piece" ? "পিস" : product.baseUnit }];

  return (
    <div className={`space-y-4 ${lines.length > 0 ? "pb-44 lg:pb-0" : ""}`}>
      <ScreenHeader
        title="কেনা"
        subtitle="SR (কোম্পানির লোক) ডেলিভারি ও নিজে কেনার হিসাব"
        onBack={onBack}
      />

      {(data?.pending ?? []).length > 0 && !pendingPurchase && (
        <div className="rounded-2xl border border-warnink bg-warnbg p-4">
          <p className="flex items-center gap-2 font-bold text-warnink">
            <PauseCircle className="h-5 w-5" aria-hidden="true" />
            কেনা এন্ট্রি বাকি আছে ({data?.pending.length} টি)
          </p>
          <div className="mt-2 space-y-2">
            {data?.pending.map((purchase) => (
              <button
                key={purchase.id}
                type="button"
                onClick={() => resumePending(purchase)}
                className="flex min-h-12 w-full items-center justify-between rounded-xl bg-card px-4 py-2 text-left text-base font-semibold "
              >
                <span>
                  {purchase.supplierId
                    ? (supplierById.get(purchase.supplierId)?.name ??
                      "সরবরাহকারী")
                    : "সরবরাহকারী নাই"}
                  {" · "}
                  {new Date(purchase.createdAt).toLocaleDateString(dateLocale())}
                </span>
                <span className="tabular-nums">
                  বিল {formatTaka(purchase.totalBillPaisa)}
                  {purchase.duePaisa > 0
                    ? ` · বাকি ${formatTaka(purchase.duePaisa)}`
                    : ""}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {pendingPurchase ? (
        <div className="flex items-center justify-between rounded-2xl border border-warnink bg-warnbg px-4 py-3">
          <p className="text-base font-bold text-warnink">
            বাকি এন্ট্রি সম্পূর্ণ করছেন — ওষুধের লাইন যোগ করুন
          </p>
          <button
            type="button"
            onClick={resetForm}
            className={`${chipCls} border-warnink bg-card`}
          >
            বাতিল
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => { setMode("sr_delivery"); setTransportTaka(""); }}
            className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 px-4 text-base font-bold transition-colors ${
              mode === "sr_delivery"
                ? "border-warnink bg-warnbg text-warnink"
                : "border-line bg-card text-ink2"
            }`}
          >
            <Truck className="h-5 w-5" aria-hidden="true" />
            <span>SR (কোম্পানির লোক) দিয়ে গেল</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("self_purchase")}
            className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 px-4 text-base font-bold transition-colors ${
              mode === "self_purchase"
                ? "border-warnink bg-warnbg text-warnink"
                : "border-line bg-card text-ink2"
            }`}
          >
            <UserCheck className="h-5 w-5" aria-hidden="true" />
            <span>নিজে কিনে আনলাম</span>
          </button>
        </div>
      )}

      {/* Supplier: recent one-tap chips, optional unless due */}
      <section className="rounded-2xl border border-line bg-card p-4 ">
        <h3 className="mb-2 text-base font-bold text-ink">
          {mode === "sr_delivery"
            ? "SR / কোম্পানি"
            : "যে দোকান থেকে কিনলেন"}{" "}
          {duePaisa !== 0 ? "(বাকি থাকলে লাগবে)" : "(না দিলেও চলবে, দিলে ইতিহাস ও ফেরত সহজ হবে)"}
        </h3>
        <div className="flex flex-wrap gap-2">
          {(data?.suppliers ?? []).slice(0, 8).map((supplier) => (
            <button
              key={supplier.id}
              type="button"
              onClick={() => {
                setSupplierId(supplier.id);
                setNewSupplierName("");
              }}
              className={`${chipCls} ${supplierId === supplier.id ? "border-warnink bg-warnbg text-warnink" : "border-line bg-card text-ink2"}`}
            >
              {supplier.name}
            </button>
          ))}
          {supplierId && (
            <button
              type="button"
              onClick={() => setSupplierId(null)}
              className={`${chipCls} border-line bg-raised text-ink2`}
            >
              সরবরাহকারী নাই
            </button>
          )}
        </div>
        {!supplierId && (
          <input
            value={newSupplierName}
            onChange={(e) => setNewSupplierName(e.target.value)}
            placeholder={mode === "sr_delivery" ? "নতুন SR / কোম্পানির নাম" : "দোকানের নাম"}
            className={`${inputCls} mt-2`}
          />
        )}
      </section>

      {/* Medicine search + recent */}
      <section className="rounded-2xl border border-line bg-card p-4 ">
        <MedicineSearchField
          value={query}
          onChange={setQuery}
          inputRef={searchRef}
          placeholder="ওষুধ খুঁজুন (যেমন: napa, paracetamol)"
        />
        {recentProducts.length > 0 && !query.trim() && (
          <div className="mt-2 flex flex-wrap gap-2">
            {recentProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => addProduct(product)}
                className={`${chipCls} border-line bg-raised text-ink`}
              >
                {product.brandName} {product.strength}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 space-y-2">
          {results.map((product) => (
            <div key={product.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addProduct(product)}
                className="flex min-h-12 flex-1 items-center justify-between rounded-xl bg-raised px-4 py-2 text-left"
              >
                <span className="font-semibold text-ink">
                  {product.brandName} {product.strength}
                  {product.isDemo ? " · ডেমো" : ""}
                </span>
                <span className="text-base text-ink3 tabular-nums">
                  স্টক{" "}
                  {
                    formatStockDisplay(
                      stockByProduct.get(product.id) ?? 0,
                      looseByProduct.get(product.id) ?? 0,
                      product.piecesPerStrip,
                      product.baseUnit,
                    ).label
                  }
                </span>
              </button>
              <button
                type="button"
                title="কেনার লিস্টে রাখুন"
                onClick={() =>
                  void addShoppingListItem(
                    product.id,
                    Math.max(
                      product.lowStockThresholdBaseUnits,
                      product.lowStockThresholdBaseUnits * 2 -
                        (stockByProduct.get(product.id) ?? 0),
                    ),
                  ).then(() => setMessage("কেনার লিস্টে রাখা হয়েছে"))
                }
                className={`${chipCls} border-line bg-card text-ink2`}
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
          {query.trim() && results.length === 0 ? (
            <AddMedicineMini
              initialName={query.trim()}
              onCreated={(product) => {
                addProduct(product);
                setQuery("");
                setMessage("নতুন ওষুধ যোগ হয়েছে, কেনার লাইনে এসেছে");
              }}
            />
          ) : null}
        </div>
      </section>

      {editor.messageBanner}
      {editor.sheet(data?.stockRows)}

      {/* Shopping list */}
      {(data?.shopping ?? []).length > 0 && (
        <Collapsible
          title="কেনার লিস্ট (কম স্টক)"
          summary={`${data?.shopping.length ?? 0}টি ওষুধ কম আছে`}
          icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
        >
          <div className="space-y-2">
            {data?.shopping.map((entry) => {
              const product = productById.get(entry.productId);
              return (
                <div
                  key={entry.productId}
                  className="flex flex-col gap-2 rounded-xl bg-raised px-4 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="text-base font-semibold text-ink">
                    {entry.productName} {entry.strength}
                    <span className="block text-base font-medium text-ink3 tabular-nums">
                      স্টক {entry.currentStockBaseUnits} · লাগবে প্রায়{" "}
                      {entry.suggestedStrips
                        ? `${entry.suggestedStrips} স্ট্রিপ`
                        : entry.suggestedQuantityBaseUnits}
                      {entry.estimatedCostPaisa != null
                        ? ` · আনুমানিক ${formatTaka(entry.estimatedCostPaisa)}`
                        : ""}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2 sm:shrink-0">
                    <button
                      type="button"
                      onClick={() => editor.open(entry.productId)}
                      className={`${chipCls} border-accent bg-card text-accentdark`}
                    >
                      দাম/পরিমাণ ঠিক করুন
                    </button>
                    <button
                      type="button"
                      disabled={!product}
                      onClick={() =>
                        product &&
                        addProduct(
                          product,
                          entry.manualItemId,
                          entry.suggestedStrips,
                        )
                      }
                      className={`${chipCls} border-warnink bg-warnbg text-warnink`}
                    >
                      কিনেছি
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </Collapsible>
      )}

      {/* Lines */}
      {lines.length > 0 && (
        <section className="space-y-3">
          {lines.map((draft, index) => {
            const product = productById.get(draft.productId);
            if (!product) return null;
            const planned = plan?.items[index];
            return (
              <div
                key={`${draft.productId}-${index}`}
                className="rounded-2xl border border-line bg-card p-4 "
              >
                <div className="mb-3 flex items-center justify-between">
                  <p className="font-bold text-ink">
                    {product.brandName} {product.strength}
                    {planned && planned.freeBaseUnits > 0 && (
                      <span className="ml-2 rounded-lg bg-accentsoft px-2 py-0.5 text-base font-bold text-accentdark">
                        বোনাসসহ {planned.totalBaseUnits} {product.baseUnit === "piece" ? "পিস" : product.baseUnit}
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => prev.filter((_, i) => i !== index))
                    }
                    className="rounded-lg p-2 text-red-600 hover:bg-dangerbg"
                    aria-label="লাইন মুছুন"
                  >
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      পরিমাণ
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={draft.quantity}
                      onChange={(e) =>
                        updateLine(index, { quantity: e.target.value })
                      }
                      className={inputCls}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      একক
                    </span>
                    <select
                      value={draft.unit}
                      onChange={(e) =>
                        updateLine(index, {
                          unit: e.target.value as PurchaseUnit,
                        })
                      }
                      className={inputCls}
                    >
                      {unitOptions(product).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      এই ওষুধের মোট দাম (টাকা)
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draft.costTaka}
                      placeholder="0"
                      onChange={(e) =>
                        updateLine(index, { costTaka: e.target.value })
                      }
                      className={inputCls}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      মেয়াদ (মাস/বছর) *
                    </span>
                    <input
                      type="month"
                      value={draft.expiryYearMonth}
                      onChange={(e) =>
                        updateLine(index, { expiryYearMonth: e.target.value })
                      }
                      className={inputCls}
                    />
                  </label>
                </div>
                <details className="mt-3 rounded-xl bg-raised px-3 py-2">
                  <summary className="flex min-h-12 cursor-pointer items-center select-none py-2 text-base font-bold text-accentdark">
                    বোনাস ও ব্যাচ নম্বর (দরকার হলে)
                  </summary>
                  <div className="grid grid-cols-2 gap-3 pb-2">
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      বোনাস / ফ্রি (একই একক)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={draft.freeQuantity}
                      placeholder="0"
                      onChange={(e) =>
                        updateLine(index, { freeQuantity: e.target.value })
                      }
                      className={inputCls}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-base font-semibold text-ink2">
                      ব্যাচ নম্বর (না দিলেও চলবে)
                    </span>
                    <input
                      value={draft.batchNumber}
                      onChange={(e) =>
                        updateLine(index, { batchNumber: e.target.value })
                      }
                      className={inputCls}
                    />
                  </label>
                  </div>
                </details>
                {!draft.expiryYearMonth || !draft.costTaka.trim() ? (
                  <p className="mt-2 text-base font-bold text-warnink">
                    {!draft.costTaka.trim() ? "দাম দিন" : ""}
                    {!draft.costTaka.trim() && !draft.expiryYearMonth ? " · " : ""}
                    {!draft.expiryYearMonth ? "মেয়াদ দিন" : ""}
                  </p>
                ) : null}
                {planned && (
                  <p className="mt-2 text-base text-ink2 tabular-nums">
                    স্টকে যোগ হবে {planned.totalBaseUnits} {product.baseUnit === "piece" ? "পিস" : product.baseUnit}
                    {planned.effectiveCostPerStripPaisa != null
                      ? ` · প্রতি স্ট্রিপ খরচ ${formatTaka(planned.effectiveCostPerStripPaisa)}`
                      : ` · প্রতি ${product.baseUnit === "piece" ? "পিস" : product.baseUnit} খরচ ${formatTaka(planned.costPerBaseUnitPaisa)}`}
                    {planned.nearExpiryWarning
                      ? " · সাবধান: মেয়াদ খুব কাছে"
                      : ""}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Bill / payment */}
      <section className="rounded-2xl border border-line bg-card p-4 ">
        <div className="grid grid-cols-2 items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-base font-semibold text-ink2">
              মোট বিল (টাকা)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={billTouched ? billTaka : String(lineTotalPaisa / 100)}
              onChange={(e) => {
                setBillTaka(e.target.value);
                setBillTouched(true);
              }}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-base font-semibold text-ink2">
              নগদ দিলাম (টাকা)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={paidTaka}
              placeholder="0"
              onChange={(e) => setPaidTaka(e.target.value)}
              className={inputCls}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPaidTaka(String(billPaisa / 100))}
            className={`${chipCls} border-line bg-raised text-ink`}
          >
            পুরো বিল নগদ
          </button>
          <button
            type="button"
            onClick={() => setPaidTaka("0")}
            className={`${chipCls} border-line bg-raised text-ink`}
          >
            পুরোটা বাকি
          </button>
          <span
            className={`flex min-h-12 items-center rounded-xl px-3 text-base font-bold tabular-nums ${
              duePaisa > 0
                ? "bg-warnbg text-warnink"
                : duePaisa < 0
                  ? "bg-sky-100 text-sky-900"
                  : "bg-emerald-100 text-accentdark"
            }`}
          >
            {duePaisa > 0
              ? `বাকি থাকবে ${formatTaka(duePaisa)}`
              : duePaisa < 0
                ? `অগ্রিম যাবে ${formatTaka(-duePaisa)}`
                : "বাকি নাই"}
          </span>
        </div>
        {mode === "self_purchase" && !pendingPurchase && (
          <label className="mt-3 block">
            <span className="mb-1 block text-base font-semibold text-ink2">
              যাতায়াত খরচ (টাকা, না থাকলে ০)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={transportTaka}
              placeholder="0"
              onChange={(e) => setTransportTaka(e.target.value)}
              className={inputCls}
            />
          </label>
        )}
        <details className="mt-3 rounded-xl bg-raised px-3 py-2">
          <summary className="flex min-h-12 cursor-pointer items-center select-none py-2 text-base font-bold text-accentdark">
            মেমো নম্বর ও ছবি (দরকার হলে)
          </summary>
          <div className="grid grid-cols-1 gap-3 pb-2 sm:grid-cols-2">

          <label className="block">
            <span className="mb-1 block text-base font-semibold text-ink2">
              মেমো নম্বর (না থাকলে খালি)
            </span>
            <input
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className={inputCls}
            />
          </label>
          <MemoPhotoField value={memoPhoto} onChange={setMemoPhoto} />
          </div>
        </details>
        {plan && plan.warningsBangla.length > 0 && (
          <p className="mt-2 text-base font-medium text-warnink">
            {plan.warningsBangla.join(" · ")}
          </p>
        )}
        {previewError && lines.length > 0 && (
          <p className="mt-2 text-base font-bold text-dangerink">
            {previewError}
          </p>
        )}
      </section>


      {lines.length > 0 ? (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 border-t-2 border-accent bg-card px-3 py-2 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-ink2">
                {lines.length}টি ওষুধ · মোট বিল
              </p>
              <p className="truncate text-3xl font-bold leading-tight text-ink tabular-nums">
                {formatTaka(billPaisa)}
              </p>
              {duePaisa !== 0 ? (
                <p className="text-base font-bold text-warnink tabular-nums">
                  {duePaisa > 0
                    ? `বাকি ${formatTaka(duePaisa)}`
                    : `অগ্রিম ${formatTaka(-duePaisa)}`}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              disabled={saving || !plan}
              onClick={() => void handleDone()}
              className="min-h-16 shrink-0 rounded-2xl bg-accent px-5 text-xl font-bold text-white active:scale-[0.98] disabled:opacity-40"
            >
              {saving ? "সেভ হচ্ছে…" : pendingPurchase ? "সম্পূর্ণ করুন" : "সেভ করুন"}
            </button>
          </div>
        </div>
      ) : null}
      <div className={`flex flex-col gap-3 sm:flex-row ${lines.length > 0 ? "hidden lg:flex" : ""}`}>
        <button
          type="button"
          disabled={saving || lines.length === 0 || !plan}
          onClick={() => void handleDone()}
          className="min-h-14 flex-1 rounded-2xl bg-accent px-6 text-xl font-bold text-white hover:bg-accentdark transition-colors enabled:active:scale-[0.99] disabled:opacity-40"
        >
          {saving
            ? "সেভ হচ্ছে…"
            : pendingPurchase
              ? "এন্ট্রি সম্পূর্ণ করুন"
              : "কেনা সেভ করুন"}
        </button>
        {!pendingPurchase && mode === "sr_delivery" && lines.length === 0 && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleQuickReceive()}
            className="min-h-14 flex-1 rounded-2xl border-2 border-warnink bg-warnbg px-6 text-lg font-bold text-warnink transition-colors active:scale-[0.99] disabled:opacity-40"
          >
            তাড়াহুড়া — পরে এন্ট্রি করব
          </button>
        )}
      </div>
      {!pendingPurchase && mode === "sr_delivery" && lines.length === 0 && (
        <p className="text-base text-ink3">
          SR (কোম্পানির লোক) অপেক্ষা করলে শুধু সরবরাহকারী, মোট বিল আর নগদ দিয়ে দ্রুত রিসিভ করুন — স্টক
          লাইন এন্ট্রির পর বাড়বে।
        </p>
      )}
    </div>
  );
}
