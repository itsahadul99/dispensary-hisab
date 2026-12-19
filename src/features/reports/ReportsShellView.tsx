import { dateLocale } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { ScreenHeader } from "../../components/StatusBadge";
import {
  BatchStockCard,
  EmptyState,
  ProductStockCard,
} from "../../components/StockItemCard";
import { useMedicineEditor } from "../../components/useMedicineEditor";
import { getCashDayView } from "../../db/cashService";
import {
  listPurchaseDetails,
  listRecentSaleDetails,
  listTodaySaleDetails,
} from "../../db/historyService";
import { listStockRows } from "../../db/repositories";
import { listBatchHealthEntries } from "../../db/stockService";
import { listSupplierBalances } from "../../db/purchaseService";
import { useLiveData } from "../../db/useLiveData";
import { listAntibioticRegister } from "../../db/saleService";
import { db } from "../../db/database";
import { cashLedgerTypeLabelBangla } from "../../domain/cashLedger";
import { formatTaka } from "../../domain/money";
import { supplierTotals } from "../../domain/purchasePlan";
import {
  bucketExpiryEntries,
  type BatchHealthEntry,
} from "../../domain/stockHealth";

type ReportDetail =
  | "within30" | "within60" | "within90" | "expired" | "quarantine"
  | "low" | "cash" | "sales" | "purchases" | "due" | "stock_value"
  | "antibiotic" | "controlled" | "returns";

const DETAIL_KEYS: ReportDetail[] = [
  "within30","within60","within90","expired","quarantine",
  "low","cash","sales","purchases","due","stock_value","antibiotic","controlled","returns",
];

function BatchDetailList({
  entries,
  onEdit,
}: {
  entries: BatchHealthEntry[];
  onEdit: (productId: string, batchId: string) => void;
}) {
  if (entries.length === 0)
    return <EmptyState>এই তালিকায় কিছু নাই</EmptyState>;
  return (
    <div className="space-y-2">
      {entries.map((entry) => (
        <BatchStockCard
          key={entry.batch.id}
          entry={entry}
          onEdit={() => onEdit(entry.product.id, entry.batch.id)}
        />
      ))}
    </div>
  );
}

export function ReportsShellView({ onBack, initialDetail }: {
  onBack: () => void;
  initialDetail?: string | null;
}) {
  const detailRef = useRef<HTMLElement>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(
    initialDetail && (DETAIL_KEYS as string[]).includes(initialDetail)
      ? (initialDetail as ReportDetail) : null,
  );
  useEffect(() => {
    if (detail) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [detail]);
  const { data } = useLiveData(async () => {
    const [entries, rows, cash, todaySales, recentSales, purchases, balances,
      antibiotic, controlled, returns] =
      await Promise.all([
        listBatchHealthEntries(), listStockRows(), getCashDayView(),
        listTodaySaleDetails(), listRecentSaleDetails(500),
        listPurchaseDetails(undefined, 500), listSupplierBalances(),
        listAntibioticRegister(200, db, "antibiotic"),
        listAntibioticRegister(200, db, "controlled"),
        db.saleReturns.orderBy("createdAt").reverse().limit(100).toArray(),
      ]);
    return { buckets: bucketExpiryEntries(entries), rows, cash, todaySales, recentSales, purchases, balances, antibiotic, controlled, returns };
  }, []);

  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const editor = useMedicineEditor();
  const lowRows = data?.rows.filter((r) => r.isLowStock) ?? [];
  const dueRows = (data?.balances ?? []).filter((b) => b.balancePaisa !== 0);
  const totals = supplierTotals(data?.balances ?? []);
  const totalDue = totals.grossDuePaisa;
  const monthSales = (data?.recentSales ?? []).filter((d) =>
    d.sale.businessDate.startsWith(month),
  );
  const monthPurchases = (data?.purchases ?? []).filter((p) =>
    p.purchase.businessDate.startsWith(month),
  );
  const stockValuePaisa = (data?.rows ?? []).reduce(
    (s, r) => s + r.stockValueCostPaisa,
    0,
  );

  const cards: { key: ReportDetail; title: string; value: string; sub: string }[] = data ? [
    { key: "within30", title: "মেয়াদ ৩০ দিনের মধ্যে", value: `${data.buckets.within30.length} ব্যাচ`,
      sub: formatTaka(data.buckets.within30.reduce((s, e) => s + e.costValuePaisa, 0)) },
    { key: "within60", title: "মেয়াদ ৬০ দিনের মধ্যে", value: `${data.buckets.within60.length} ব্যাচ`,
      sub: formatTaka(data.buckets.within60.reduce((s, e) => s + e.costValuePaisa, 0)) },
    { key: "within90", title: "মেয়াদ ৯০ দিনের মধ্যে", value: `${data.buckets.within90.length} ব্যাচ`,
      sub: formatTaka(data.buckets.nearExpiryValuePaisa) },
    { key: "expired", title: "মেয়াদ শেষ স্টক", value: `${data.buckets.expired.length} ব্যাচ`,
      sub: formatTaka(data.buckets.expiredValuePaisa) },
    { key: "quarantine", title: "কোয়ারেন্টিন স্টক", value: `${data.buckets.quarantined.length} ব্যাচ`, sub: "বিক্রি বন্ধ" },
    { key: "low", title: "স্টক কম ওষুধ", value: `${lowRows.length}টি`, sub: "কেনার তালিকায় যাবে" },
    { key: "cash", title: "আজ ড্রয়ারে থাকার কথা", value: formatTaka(data.cash.summary.expectedCashPaisa),
      sub: data.cash.dayClose ? "দিন শেষ সেভ আছে" : "দিন শেষ বাকি" },
    { key: "sales", title: "মাসের বিক্রি", value: formatTaka(monthSales.reduce((s, d) => s + d.sale.totalPaisa, 0)),
      sub: `${monthSales.length}টি বিক্রি • লাভ প্রায় ${formatTaka(monthSales.reduce((s, d) => s + (d.profitPaisa ?? 0), 0))}` },
    { key: "purchases", title: "মাসের কেনা", value: `${monthPurchases.length}টি`,
      sub: formatTaka(monthPurchases.reduce((s, p) => s + p.purchase.totalBillPaisa, 0)) },
    { key: "stock_value", title: "স্টকের কেনা মূল্য", value: formatTaka(stockValuePaisa),
      sub: "বিক্রিযোগ্য স্টক, কেনা দামে" },
    { key: "due", title: "সরবরাহকারী বাকি", value: formatTaka(totalDue),
      sub: totals.advancePaisa > 0
        ? `${totals.dueCount} জনের বাকি • অগ্রিম ${formatTaka(totals.advancePaisa)} • নিট ${formatTaka(totals.netDuePaisa)}`
        : `${totals.dueCount} জনের বাকি` },
    { key: "antibiotic", title: "অ্যান্টিবায়োটিক রেজিস্টার", value: `${data.antibiotic.length}টি`, sub: "তারিখ, ওষুধ, পরিমাণ, Rx" },
    { key: "controlled", title: "নিয়ন্ত্রিত ওষুধ রেজিস্টার", value: `${data.controlled.length}টি`, sub: "আলাদা রেজিস্টার" },
    { key: "returns", title: "গ্রাহক ফেরত", value: `${data.returns.length}টি`,
      sub: formatTaka(data.returns.reduce((s, r) => s + r.refundPaisa, 0)) },
  ] : [];

  const detailTitle = cards.find((c) => c.key === detail)?.title ?? "বিস্তারিত";

  return (
    <div className="space-y-4">
      <ScreenHeader title="রিপোর্ট" subtitle="কার্ডে ট্যাপ করলেই বিস্তারিত তালিকা, ওষুধে ট্যাপ করলেই দাম/পরিমাণ ঠিক করা যাবে" onBack={onBack} />
      {editor.messageBanner}
      {editor.sheet(data?.rows)}
      {!data ? (
        <p className="rounded-2xl bg-card p-6 text-center font-bold">লোড হচ্ছে…</p>
      ) : (
        <>
          <label className="flex flex-wrap items-center gap-2 text-base font-bold text-ink2">
            মাস বেছে নিন (বিক্রি/কেনার হিসাব)
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-12 rounded-xl border-2 border-line bg-card px-3 text-lg font-bold text-ink"
            />
          </label>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {cards.map((card) => (
              <button key={card.key} type="button"
                onClick={() => setDetail(detail === card.key ? null : card.key)}
                className={`flex min-h-32 flex-col rounded-2xl border-2 p-3 text-left sm:p-4 ${detail === card.key ? "border-accent bg-accentsoft" : "border-line bg-card"}`}>
                <p className="text-base font-semibold leading-snug text-ink2">{card.title}</p>
                <p className="mt-1 break-words text-lg font-bold tabular-nums sm:text-xl">{card.value}</p>
                <p className="text-base font-semibold text-ink3 tabular-nums">{card.sub}</p>
                <p className="mt-auto pt-1 text-base font-bold text-accentdark">
                  {detail === card.key ? "বন্ধ করুন ▲" : "দেখুন ▼"}
                </p>
              </button>
            ))}
          </div>

          {detail ? (
            <section ref={detailRef} className="scroll-mt-36 space-y-3 sm:scroll-mt-24 rounded-2xl border border-line bg-card p-4">
              <h3 className="text-lg font-bold">{detailTitle} — বিস্তারিত</h3>
              {detail === "within30" ? <BatchDetailList entries={data.buckets.within30} onEdit={editor.open} /> : null}
              {detail === "within60" ? <BatchDetailList entries={data.buckets.within60} onEdit={editor.open} /> : null}
              {detail === "within90" ? <BatchDetailList entries={data.buckets.within90} onEdit={editor.open} /> : null}
              {detail === "expired" ? <BatchDetailList entries={data.buckets.expired} onEdit={editor.open} /> : null}
              {detail === "quarantine" ? (
                <BatchDetailList
                  entries={[...data.buckets.quarantined,
                    ...data.buckets.unknownExpiry.filter((e) => !e.isQuarantined)]}
                  onEdit={editor.open}
                />
              ) : null}

              {detail === "low" ? (
                lowRows.length === 0 ? (
                  <EmptyState>স্টক কম ওষুধ নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {lowRows.map((row) => (
                      <ProductStockCard
                        key={row.product.id}
                        row={row}
                        extraMeta={`সতর্কতা সীমা ${row.product.lowStockThresholdBaseUnits} পিস`}
                        onEdit={() => editor.open(row.product.id)}
                      />
                    ))}
                  </div>
                )
              ) : null}

              {detail === "cash" ? (
                data.cash.events.length === 0 ? (
                  <EmptyState>আজ কোনো ক্যাশ এন্ট্রি নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {data.cash.events.map((event) => (
                      <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised px-4 py-3">
                        <span className="font-bold">
                          {cashLedgerTypeLabelBangla(event.type)}
                          {event.note ? <span className="font-semibold text-ink2"> — {event.note}</span> : null}
                          <span className="block text-base font-medium text-ink3">
                            {new Date(event.createdAt).toLocaleString(dateLocale())}
                          </span>
                        </span>
                        <span className={`font-bold tabular-nums ${event.amountPaisa >= 0 ? "text-accentdark" : "text-dangerink"}`}>
                          {event.amountPaisa >= 0 ? "+" : "-"}{formatTaka(Math.abs(event.amountPaisa))}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "sales" ? (
                monthSales.length === 0 ? (
                  <EmptyState>এই মাসে বিক্রি নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {monthSales.map(({ sale, items, profitPaisa }) => (
                      <div key={sale.id} className="rounded-xl bg-raised px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold tabular-nums">
                            {sale.businessDate} • {new Date(sale.createdAt).toLocaleTimeString(dateLocale())}
                            {sale.bakiPaisa > 0 ? ` • বাকি ${formatTaka(sale.bakiPaisa)}${sale.bakiName ? ` (${sale.bakiName})` : ""}` : ""}
                          </p>
                          <p className="text-lg font-bold tabular-nums">
                            {formatTaka(sale.totalPaisa)}
                            {profitPaisa !== null ? (
                              <span className="ml-2 text-base font-semibold text-accentdark">লাভ প্রায় {formatTaka(profitPaisa)}</span>
                            ) : null}
                          </p>
                        </div>
                        <ul className="mt-1 space-y-0.5 text-base text-ink2 tabular-nums">
                          {items.map((item) => (
                            <li key={item.id} className="flex flex-wrap justify-between gap-2">
                              <span className="min-w-0 break-words">{item.productNameSnapshot} × {item.quantityBaseUnits} {item.soldAs === "strip" ? "স্ট্রিপে" : item.soldAs === "box" ? "বক্সে" : "পিসে"}</span>
                              <span>{formatTaka(item.lineTotalPaisa)}</span>
                            </li>
                          ))}
                        </ul>
                        {sale.discountPaisa > 0 ? (
                          <p className="text-base text-ink2 tabular-nums">ছাড় {formatTaka(sale.discountPaisa)}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "purchases" ? (
                monthPurchases.length === 0 ? (
                  <EmptyState>এই মাসে কেনা নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {monthPurchases.map(({ purchase, supplierName, lines }) => (
                      <div key={purchase.id} className="rounded-xl bg-raised px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold tabular-nums">
                            {purchase.businessDate} • {purchase.sourceType === "sr_delivery" ? "SR কেনা" : "নিজে কেনা"}
                            {" "}• {supplierName ?? "সরবরাহকারী নাই"}
                            {purchase.invoiceNumber ? ` • মেমো ${purchase.invoiceNumber}` : " • মেমো নাই"}
                            {purchase.status === "pending_entry" ? " • এন্ট্রি বাকি" : ""}
                          </p>
                          <p className="text-lg font-bold tabular-nums">বিল {formatTaka(purchase.totalBillPaisa)}</p>
                        </div>
                        {purchase.memoPhotoDataUrl ? (
                          <img src={purchase.memoPhotoDataUrl} alt="মেমোর ছবি" className="mt-2 h-20 w-20 rounded-xl border border-line object-cover" />
                        ) : null}
                        <p className="text-base text-ink2 tabular-nums">
                          {purchase.totalBillPaisa === 0 && purchase.status === "completed" ? "ফ্রি/স্যাম্পল • " : ""}
                          নগদ দেওয়া {formatTaka(purchase.cashPaidPaisa)} • বাকি {formatTaka(purchase.duePaisa)}
                          {purchase.transportExpensePaisa > 0 ? ` • যাতায়াত ${formatTaka(purchase.transportExpensePaisa)}` : ""}
                        </p>
                        {lines.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-base text-ink2 tabular-nums">
                            {lines.map(({ item, productName, quantityLabel }) => (
                              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                                <span className="min-w-0 break-words">{productName} • {quantityLabel} • মেয়াদ {item.expiryYearMonth || "জানা নাই"}
                                  {item.batchNumber ? ` • ব্যাচ ${item.batchNumber}` : ""}</span>
                                <span>{formatTaka(item.lineTotalCostPaisa)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-base font-semibold text-warnink">ওষুধের লাইন এন্ট্রি বাকি — কেনা স্ক্রিন থেকে শেষ করুন</p>
                        )}
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "antibiotic" || detail === "controlled" ? (
                (detail === "antibiotic" ? data.antibiotic : data.controlled).length === 0 ? (
                  <EmptyState>রেজিস্টারে কোনো এন্ট্রি নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {(detail === "antibiotic" ? data.antibiotic : data.controlled).map((e) => (
                      <div key={e.id} className="rounded-xl bg-raised px-4 py-3">
                        <p className="text-lg font-bold">{e.productNameSnapshot} {e.strength}</p>
                        <p className="text-base text-ink2 tabular-nums">
                          {e.businessDate} • {e.quantityBaseUnits} পিস • {formatTaka(e.totalPaisa)}
                          {e.prescriptionReference ? ` • Rx/কারণ: ${e.prescriptionReference}` : " • Rx দেওয়া হয়নি"}
                        </p>
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "returns" ? (
                data.returns.length === 0 ? (
                  <EmptyState>কোনো ফেরত নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {data.returns.map((r) => (
                      <div key={r.id} className="rounded-xl bg-raised px-4 py-3">
                        <p className="text-lg font-bold">{r.productNameSnapshot} × {r.quantityBaseUnits}</p>
                        <p className="text-base text-ink2 tabular-nums">
                          {r.businessDate} • ফেরত {formatTaka(r.refundPaisa)} •{" "}
                          {r.restocked ? "স্টকে ফিরেছে" : "স্টকে ফেরেনি"}
                          {r.note ? ` • ${r.note}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "stock_value" ? (
                <div className="space-y-2">
                  <p className="text-base font-semibold text-ink2">
                    বিক্রিযোগ্য স্টকের কেনা মূল্য। কোয়ারেন্টিন/মেয়াদ শেষ স্টক এতে নাই; দাম জানা না থাকলে ০ ধরা হয়।
                  </p>
                  {[...data.rows]
                    .filter((r) => r.totalBaseUnits > 0)
                    .sort((a, b) => b.stockValueCostPaisa - a.stockValueCostPaisa)
                    .map((row) => (
                      <ProductStockCard
                        key={row.product.id}
                        row={row}
                        extraMeta={`কেনা মূল্য ${formatTaka(row.stockValueCostPaisa)}`}
                        onEdit={() => editor.open(row.product.id)}
                      />
                    ))}
                </div>
              ) : null}

              {detail === "due" ? (
                dueRows.length === 0 ? (
                  <EmptyState>কারো বাকি নাই</EmptyState>
                ) : (
                  <div className="space-y-2">
                    {dueRows.map((row) => (
                      <div key={row.supplierId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised px-4 py-3">
                        <div>
                          <p className="text-lg font-bold">{row.name}</p>
                          <p className="text-base text-ink2">
                            {row.phone ? `ফোন ${row.phone} • ` : ""}
                            {row.oldestDueAt
                              ? `সবচেয়ে পুরানো বাকি ${new Date(row.oldestDueAt).toLocaleDateString(dateLocale())}`
                              : row.openingDuePaisa > 0 ? "শুরুর বাকি" : ""}
                          </p>
                        </div>
                        <p className={`text-lg font-bold tabular-nums ${row.balancePaisa > 0 ? "text-warnink" : "text-accentdark"}`}>
                          {row.balancePaisa > 0 ? `বাকি ${formatTaka(row.balancePaisa)}` : `অগ্রিম ${formatTaka(-row.balancePaisa)}`}
                        </p>
                      </div>
                    ))}
                    <p className="text-base font-semibold text-ink2">পরিশোধ করতে সরবরাহকারী স্ক্রিনে যান।</p>
                  </div>
                )
              ) : null}
            </section>
          ) : (
            <p className="text-base font-semibold text-ink2">
              যেকোনো কার্ডে ট্যাপ করলে ওষুধ/বিক্রি/কেনার বিস্তারিত তালিকা দেখাবে।
            </p>
          )}
        </>
      )}
    </div>
  );
}
