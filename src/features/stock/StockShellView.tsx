import { confirmDialog } from "../../ui/dialogs";
import { useState } from "react";
import { ScreenHeader } from "../../components/StatusBadge";
import { MedicineSearchField } from "../../components/MedicineSearchField";
import {
  BatchStockCard,
  EmptyState,
  ProductStockCard,
} from "../../components/StockItemCard";
import { useMedicineEditor } from "../../components/useMedicineEditor";
import {
  addOpeningStock,
  addProduct,
  listStockRows,
  type StockRow,
} from "../../db/repositories";
import {
  destroyQuarantinedBatch,
  fixUnknownExpiry,
  listBatchHealthEntries,
  quarantineExpiredBatch,
} from "../../db/stockService";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka, takaToPaisa } from "../../domain/money";
import {
  bucketExpiryEntries,
  quarantineActionFor,
  type BatchHealthEntry,
} from "../../domain/stockHealth";

type StockFilter = "all" | "low" | "near_expiry" | "expired" | "quarantine";
const STOCK_FILTERS: { key: StockFilter; label: string }[] = [
  { key: "all", label: "সব স্টক" },
  { key: "low", label: "স্টক কম" },
  { key: "near_expiry", label: "মেয়াদ কাছে (৯০ দিন)" },
  { key: "expired", label: "মেয়াদ শেষ" },
  { key: "quarantine", label: "কোয়ারেন্টিন" },
];

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg";
const labelCls = "text-base font-bold text-ink2";

export function StockShellView({
  onBack,
  initialFilter,
}: {
  onBack: () => void;
  initialFilter?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [sealed, setSealed] = useState("0");
  const [loose, setLoose] = useState("0");
  const [baseQty, setBaseQty] = useState("0");
  const [expiry, setExpiry] = useState("");
  const [unknownExpiry, setUnknownExpiry] = useState(false);
  const [batchNo, setBatchNo] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [message, setMessage] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showEntry, setShowEntry] = useState(false);
  const [newName, setNewName] = useState("");
  const [newStrength, setNewStrength] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newGeneric, setNewGeneric] = useState("");
  const [newPieces, setNewPieces] = useState("10");
  const [newMrp, setNewMrp] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [newAntibiotic, setNewAntibiotic] = useState(false);
  const editor = useMedicineEditor();

  const [filter, setFilter] = useState<StockFilter>(
    initialFilter === "low" ||
      initialFilter === "near_expiry" ||
      initialFilter === "expired" ||
      initialFilter === "quarantine"
      ? initialFilter
      : "all",
  );
  const [fixExpiryByBatch, setFixExpiryByBatch] = useState<
    Record<string, string>
  >({});
  const { data: rows, error } = useLiveData(
    () => listStockRows(undefined, query),
    [query],
  );
  const { data: allRows } = useLiveData(() => listStockRows(), []);
  const { data: healthEntries } = useLiveData(
    () => listBatchHealthEntries(),
    [],
  );
  const buckets = bucketExpiryEntries(healthEntries ?? []);
  const visibleRows =
    filter === "low" ? (rows ?? []).filter((r) => r.isLowStock) : rows;
  const batchEntries: BatchHealthEntry[] =
    filter === "near_expiry"
      ? buckets.within90
      : filter === "expired"
        ? buckets.expired
        : filter === "quarantine"
          ? [
              ...buckets.quarantined,
              ...buckets.unknownExpiry.filter((e) => !e.isQuarantined),
            ]
          : [];

  async function runBatchAction(
    action: () => Promise<unknown>,
    success: string,
  ) {
    try {
      await action();
      setMessage(success);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "কাজ হয়নি");
    }
  }
  const selected: StockRow | undefined = rows?.find(
    (r) => r.product.id === selectedId,
  );

  async function submitOpening() {
    if (!selected) {
      setMessage("আগে ওষুধ বাছুন");
      return;
    }
    try {
      await addOpeningStock({
        productId: selected.product.id,
        sealedStrips: Number(sealed) || 0,
        looseUnits: Number(loose) || 0,
        baseQuantity: Number(baseQty) || 0,
        expiryYearMonth: unknownExpiry ? "" : expiry,
        batchNumber: batchNo,
        totalCostPaisa: totalCost ? takaToPaisa(totalCost) : null,
      });
      setMessage(
        unknownExpiry
          ? "শুরুর স্টক সেভ হয়েছে — মেয়াদ জানা নেই বলে কোয়ারেন্টিনে আছে, বিক্রি হবে না। স্ট্রিপ দেখে মেয়াদ দিলে বিক্রির স্টকে যাবে।"
          : "শুরুর স্টক সেভ হয়েছে",
      );
      setSealed("0");
      setLoose("0");
      setBaseQty("0");
      setExpiry("");
      setUnknownExpiry(false);
      setBatchNo("");
      setTotalCost("");
      setSelectedId("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "সেভ হয়নি");
    }
  }

  async function submitProduct() {
    try {
      const pieces = Math.max(1, Number(newPieces) || 1);
      const mrpStrip = newMrp ? takaToPaisa(newMrp) : null;
      const product = await addProduct({
        brandName: newName,
        genericName: newGeneric,
        strength: newStrength,
        dosageForm: "Tablet",
        company: newCompany,
        piecesPerStrip: pieces,
        stripsPerBox: 10,
        mrpPerStripPaisa: pieces > 1 ? mrpStrip : null,
        mrpPerBaseUnitPaisa: mrpStrip ? Math.round(mrpStrip / pieces) : 0,
        aliases: newAliases.split(",").map((a) => a.trim()).filter(Boolean),
        lowStockThresholdBaseUnits: newThreshold
          ? Math.max(0, Number(newThreshold) || 0)
          : undefined,
        isAntibiotic: newAntibiotic,
      });
      setSelectedId(product.id);
      setShowAdd(false);
      // Clear the form so reopening it never shows the previous medicine.
      setNewName("");
      setNewStrength("");
      setNewCompany("");
      setNewGeneric("");
      setNewPieces("10");
      setNewMrp("");
      setNewAliases("");
      setNewThreshold("");
      setNewAntibiotic(false);
      setMessage("নতুন ওষুধ যোগ হয়েছে");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "যোগ হয়নি");
    }
  }

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="স্টক"
        subtitle="অফলাইন ডাটাবেস • সিল করা স্ট্রিপ + খোলা পিস"
        onBack={onBack}
      />
      <MedicineSearchField value={query} onChange={setQuery} autoFocus />
      <p className="text-base font-semibold text-ink2">
        ওষুধে ট্যাপ করলে দাম, পরিমাণ, মেয়াদ ঠিক করা যাবে।
      </p>
      {error ? (
        <p className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">
          {message}
        </p>
      ) : null}
      {editor.messageBanner}

      {editor.sheet(allRows ?? rows)}

      <button
        type="button"
        onClick={() => setShowEntry((v) => !v)}
        className="min-h-14 w-full rounded-xl border-2 border-accent bg-card px-4 text-lg font-bold text-accentdark"
      >
        {showEntry ? "শুরুর স্টক এন্ট্রি বন্ধ করুন" : "+ শুরুর স্টক এন্ট্রি"}
      </button>
      {showEntry ? (
      <section className="rounded-2xl border border-line bg-card p-4">
        <h3 className="text-lg font-bold">শুরুর স্টক এন্ট্রি</h3>
        <p className="text-base text-ink2">
          ওষুধ সিলেক্ট করে সিল করা স্ট্রিপ ও খোলা পিস আলাদা লিখুন। মেয়াদ মাস/বছর দিন।
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={labelCls}>
            ওষুধ
            <select
              className={inputCls}
              value={selected?.product.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <option value="">ওষুধ বাছুন</option>
              {(rows ?? []).map((r) => (
                <option key={r.product.id} value={r.product.id}>
                  {r.product.brandName} {r.product.strength}{" "}
                  {r.product.dosageForm}
                  {r.product.isDemo ? " (Demo)" : ""}
                </option>
              ))}
            </select>
          </label>
          {!selected || selected.product.piecesPerStrip > 1 ? (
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
              পরিমাণ ({selected?.product.baseUnit ?? "পিস"})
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
              placeholder="2027-06"
              disabled={unknownExpiry}
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
            />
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
            মোট কেনা দাম টাকা (ঐচ্ছিক)
            <input
              type="number"
              min="0"
              className={inputCls}
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
            />
          </label>
          <label className="flex min-h-12 items-center gap-2 font-bold">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={unknownExpiry}
              onChange={(e) => setUnknownExpiry(e.target.checked)}
            />{" "}
            মেয়াদ জানা নাই
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={submitOpening}
            className="min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
          >
            স্টক সেভ করুন
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="min-h-12 rounded-xl border border-line bg-card px-5 font-bold"
          >
            নতুন ওষুধ যোগ করুন
          </button>
        </div>
        {showAdd ? (
          <div className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={labelCls}>
              নাম
              <input
                className={inputCls}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              শক্তি
              <input
                className={inputCls}
                placeholder="500 mg"
                value={newStrength}
                onChange={(e) => setNewStrength(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              কোম্পানি
              <input
                className={inputCls}
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              জেনেরিক
              <input
                className={inputCls}
                value={newGeneric}
                onChange={(e) => setNewGeneric(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              প্রতি স্ট্রিপে পিস
              <input
                type="number"
                className={inputCls}
                value={newPieces}
                onChange={(e) => setNewPieces(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              স্ট্রিপ MRP টাকা
              <input
                type="number"
                className={inputCls}
                value={newMrp}
                onChange={(e) => setNewMrp(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              অন্য নামে খুঁজলে (কমা দিয়ে)
              <input
                className={inputCls}
                placeholder="যেমন: napa, paracetamol"
                value={newAliases}
                onChange={(e) => setNewAliases(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              স্টক কম সতর্কতা (পিস)
              <input
                type="number"
                min="0"
                className={inputCls}
                placeholder="20"
                value={newThreshold}
                onChange={(e) => setNewThreshold(e.target.value)}
              />
            </label>
            <label className="flex min-h-12 items-center gap-2 font-bold">
              <input
                type="checkbox"
                className="h-6 w-6"
                checked={newAntibiotic}
                onChange={(e) => setNewAntibiotic(e.target.checked)}
              />
              অ্যান্টিবায়োটিক
            </label>
            <button
              type="button"
              onClick={submitProduct}
              className="min-h-12 rounded-xl bg-ink px-5 font-bold text-white"
            >
              যোগ করুন
            </button>
          </div>
        ) : null}
      </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {STOCK_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`min-h-12 rounded-xl px-3 font-bold ${filter === f.key ? "bg-accent text-white" : "border border-line bg-card"}`}
          >
            {f.label}
            {f.key === "low"
              ? ` (${(rows ?? []).filter((r) => r.isLowStock).length})`
              : ""}
            {f.key === "near_expiry" ? ` (${buckets.within90.length})` : ""}
            {f.key === "expired" ? ` (${buckets.expired.length})` : ""}
            {f.key === "quarantine" ? ` (${buckets.quarantined.length + buckets.unknownExpiry.filter((e) => !e.isQuarantined).length})` : ""}
          </button>
        ))}
      </div>
      {filter === "near_expiry" ? (
        <p className="rounded-xl bg-warnbg p-3 font-bold text-warnink">
          ৯০ দিনের মধ্যে মেয়াদ শেষ হবে এমন স্টকের কেনা মূল্য{" "}
          {formatTaka(buckets.nearExpiryValuePaisa)} — আগে বিক্রি করুন।
        </p>
      ) : null}
      {filter === "expired" ? (
        <p className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          মেয়াদ শেষ স্টক বিক্রি হবে না। মোট কেনা মূল্য{" "}
          {formatTaka(buckets.expiredValuePaisa)} — কোয়ারেন্টিনে পাঠিয়ে ফেরত/নষ্ট
          রেকর্ড করুন।
        </p>
      ) : null}

      {filter === "near_expiry" ||
      filter === "expired" ||
      filter === "quarantine" ? (
        <div className="space-y-3">
          {batchEntries.map((entry) => {
            const action = quarantineActionFor(entry);
            return (
              <BatchStockCard
                key={entry.batch.id}
                entry={entry}
                onEdit={() => editor.open(entry.product.id, entry.batch.id)}
              >
                {action === "quarantine" ? (
                  <button
                    type="button"
                    onClick={() =>
                      runBatchAction(
                        () => quarantineExpiredBatch(entry.batch.id),
                        "কোয়ারেন্টিনে পাঠানো হয়েছে, বিক্রি বন্ধ",
                      )
                    }
                    className="mt-3 min-h-12 rounded-xl bg-red-700 px-4 font-bold text-white"
                  >
                    কোয়ারেন্টিনে পাঠান
                  </button>
                ) : null}
                {action === "destroy" ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: "নষ্ট হিসেবে রেকর্ড করবেন?",
                          message: "এই মেয়াদ শেষ স্টক নষ্ট হিসেবে রেকর্ড করবেন?",
                          confirmLabel: "নষ্ট করুন",
                          tone: "danger",
                        })
                      )
                        void runBatchAction(
                          () => destroyQuarantinedBatch(entry.batch.id),
                          "নষ্ট স্টক রেকর্ড হয়েছে",
                        );
                    }}
                    className="mt-3 min-h-12 rounded-xl border border-red-300 bg-card px-4 font-bold text-dangerink"
                  >
                    নষ্ট রেকর্ড করুন
                  </button>
                ) : null}
                {action === "fix_expiry" ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className={labelCls}>
                      স্ট্রিপ দেখে মেয়াদ দিন (মাস/বছর)
                      <input
                        type="month"
                        className={inputCls}
                        placeholder="2027-06"
                        value={fixExpiryByBatch[entry.batch.id] ?? ""}
                        onChange={(e) =>
                          setFixExpiryByBatch((prev) => ({
                            ...prev,
                            [entry.batch.id]: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        runBatchAction(
                          () =>
                            fixUnknownExpiry(
                              entry.batch.id,
                              fixExpiryByBatch[entry.batch.id] ?? "",
                            ),
                          "মেয়াদ ঠিক করা হয়েছে",
                        )
                      }
                      className="min-h-12 rounded-xl bg-accent px-4 font-bold text-white"
                    >
                      মেয়াদ ঠিক করুন
                    </button>
                  </div>
                ) : null}
              </BatchStockCard>
            );
          })}
          {batchEntries.length === 0 ? (
            <EmptyState>এই তালিকায় কিছু নাই</EmptyState>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {(visibleRows ?? []).map((row) => (
            <ProductStockCard
              key={row.product.id}
              row={row}
              onEdit={() => {
                setSelectedId(row.product.id);
                editor.open(row.product.id);
              }}
            />
          ))}
          {visibleRows && visibleRows.length === 0 ? (
            <div className="rounded-2xl bg-card p-6 text-center">
              <p className="font-bold">
                {query.trim()
                  ? "এই নামে ওষুধ পাওয়া যায়নি"
                  : filter === "low"
                    ? "স্টক কম এমন ওষুধ নাই"
                    : "এখনো কোনো ওষুধ যোগ করা হয়নি"}
              </p>
              <p className="mt-1 text-base text-ink2">
                {query.trim()
                  ? "নাম ঠিক আছে কিনা দেখুন, বা নতুন ওষুধ যোগ করুন।"
                  : "নতুন ওষুধ যোগ করে শুরুর স্টক দিন।"}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewName(query.trim());
                  setShowEntry(true);
                  setShowAdd(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="mt-3 min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
              >
                {query.trim()
                  ? "এই নামে নতুন ওষুধ যোগ করুন"
                  : "নতুন ওষুধ যোগ করুন"}
              </button>
            </div>
          ) : null}
          {!rows ? (
            <p className="rounded-2xl bg-card p-6 text-center font-bold">
              লোড হচ্ছে…
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
