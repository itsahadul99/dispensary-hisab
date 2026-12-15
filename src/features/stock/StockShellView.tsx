import { useState } from "react";
import { ExpiryBadge, ScreenHeader } from "../../components/StatusBadge";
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
import { StockEditPanel } from "./StockEditPanel";
import {
  bucketExpiryEntries,
  quarantineActionFor,
  severityOfHealthClass,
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
  const [newName, setNewName] = useState("");
  const [newStrength, setNewStrength] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newGeneric, setNewGeneric] = useState("");
  const [newPieces, setNewPieces] = useState("10");
  const [newMrp, setNewMrp] = useState("");
  const [newAliases, setNewAliases] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [newAntibiotic, setNewAntibiotic] = useState(false);
  const [editProductId, setEditProductId] = useState<string | null>(null);
  const [editBatchId, setEditBatchId] = useState<string | undefined>(undefined);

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
  const selected: StockRow | undefined =
    rows?.find((r) => r.product.id === selectedId) ?? rows?.[0];

  async function submitOpening() {
    if (!selected) return;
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
      setMessage("শুরুর স্টক সেভ হয়েছে");
      setSealed("0");
      setLoose("0");
      setBaseQty("0");
      setBatchNo("");
      setTotalCost("");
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
      <input
        data-search-input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ওষুধ খুঁজুন: napa, nepa, paracetamol, seclo…"
        className="min-h-14 w-full rounded-2xl border-2 border-accent bg-card px-4 text-lg font-semibold"
      />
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

      {editProductId
        ? (() => {
            const editRow = (rows ?? []).find(
              (r) => r.product.id === editProductId,
            );
            return editRow ? (
              <StockEditPanel
                key={`${editRow.product.id}-${editBatchId ?? ""}`}
                row={editRow}
                initialBatchId={editBatchId}
                onClose={() => setEditProductId(null)}
                onSaved={setMessage}
              />
            ) : null;
          })()
        : null}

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
              {(rows ?? []).map((r) => (
                <option key={r.product.id} value={r.product.id}>
                  {r.product.brandName} {r.product.strength}{" "}
                  {r.product.dosageForm}
                  {r.product.isDemo ? " (Demo)" : ""}
                </option>
              ))}
            </select>
          </label>
          {selected && selected.product.piecesPerStrip > 1 ? (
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
              পরিমাণ ({selected?.product.baseUnit ?? "piece"})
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
            মেয়াদ (YYYY-MM)
            <input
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
                placeholder="nepa, paracitamol"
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
            {f.key === "quarantine" ? ` (${buckets.quarantined.length})` : ""}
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
              <div
                key={entry.batch.id}
                className="rounded-2xl border border-line bg-card p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">
                      {entry.product.brandName} {entry.product.strength}{" "}
                      {entry.product.dosageForm}
                    </h3>
                    <p className="text-base text-ink2">
                      ব্যাচ {entry.batch.batchNumber ?? "জানা নাই"} • সরবরাহকারী{" "}
                      {entry.supplierName ?? "জানা নাই"} • কেনা মূল্য{" "}
                      {formatTaka(entry.costValuePaisa)}
                      {entry.daysRemaining !== null
                        ? ` • ${entry.daysRemaining >= 0 ? `${entry.daysRemaining} দিন বাকি` : `${Math.abs(entry.daysRemaining)} দিন আগে মেয়াদ শেষ`}`
                        : " • মেয়াদ জানা নাই"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-xl bg-raised px-3 py-1.5 font-bold text-ink tabular-nums">
                      {entry.stockLabel}
                    </span>
                    {entry.batch.expiryYearMonth ? (
                      <ExpiryBadge
                        severity={severityOfHealthClass(entry.healthClass)}
                        expiryYearMonth={entry.batch.expiryYearMonth}
                      />
                    ) : (
                      <span className="rounded-full bg-raised px-2.5 py-0.5 text-base font-bold">
                        মেয়াদ জানা নাই
                      </span>
                    )}
                    {entry.isQuarantined ? (
                      <span className="rounded-full bg-dangerbg px-2.5 py-0.5 text-base font-bold text-dangerink">
                        কোয়ারেন্টিন
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditProductId(entry.product.id);
                    setEditBatchId(entry.batch.id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="mt-3 mr-2 min-h-12 rounded-xl border border-accent bg-card px-4 font-bold text-accentdark"
                >
                  দাম/পরিমাণ ঠিক করুন
                </button>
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
                    onClick={() => {
                      if (
                        window.confirm(
                          "এই মেয়াদ শেষ স্টক নষ্ট হিসেবে রেকর্ড করবেন?",
                        )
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
                      স্ট্রিপ দেখে মেয়াদ দিন (YYYY-MM)
                      <input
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
              </div>
            );
          })}
          {batchEntries.length === 0 ? (
            <p className="rounded-2xl bg-card p-6 text-center font-bold">
              এই তালিকায় কিছু নাই
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {(visibleRows ?? []).map((row) => (
            <button
              key={row.product.id}
              type="button"
              onClick={() => {
                setSelectedId(row.product.id);
                setEditProductId(row.product.id);
                setEditBatchId(undefined);
              }}
              className="flex w-full flex-col justify-between gap-3 rounded-2xl border border-line bg-card p-4 text-left sm:flex-row sm:items-center"
            >
              <div>
                <h3 className="text-lg font-bold">
                  {row.product.brandName} {row.product.strength}{" "}
                  {row.product.dosageForm}
                  {row.product.isDemo ? (
                    <span className="ml-2 rounded bg-warnbg px-2 py-0.5 text-base text-warnink">
                      ডেমো
                    </span>
                  ) : null}
                  {row.product.isAntibiotic ? (
                    <span className="ml-2 rounded bg-dangerbg px-2 py-0.5 text-base text-dangerink">
                      অ্যান্টিবায়োটিক
                    </span>
                  ) : null}
                </h3>
                <p className="text-base text-ink2">
                  {row.product.genericName} • {row.product.company} • MRP{" "}
                  {formatTaka(
                    row.product.defaultMrpPerStripPaisa ??
                      row.product.defaultMrpPerBaseUnitPaisa,
                  )}
                  {row.product.piecesPerStrip > 1 ? "/strip" : ""}
                </p>
                {row.isLowStock ? (
                  <p className="text-base font-bold text-dangerink">স্টক কম</p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-xl bg-raised px-3 py-1.5 font-bold text-ink tabular-nums">
                  {row.stockLabel}
                </span>
                {row.nearestExpiry ? (
                  <ExpiryBadge
                    severity={
                      row.expirySeverity === "unknown"
                        ? "warning_90"
                        : row.expirySeverity
                    }
                    expiryYearMonth={row.nearestExpiry}
                  />
                ) : (
                  <span className="rounded-full bg-raised px-2.5 py-0.5 text-base font-bold">
                    মেয়াদ জানা নাই
                  </span>
                )}
              </div>
            </button>
          ))}
          {visibleRows && visibleRows.length === 0 ? (
            <div className="rounded-2xl bg-card p-6 text-center">
              <p className="font-bold">ওষুধ পাওয়া যায়নি</p>
              <button
                type="button"
                onClick={() => {
                  setNewName(query.trim());
                  setShowAdd(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="mt-3 min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
              >
                এই নামে নতুন ওষুধ যোগ করুন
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
