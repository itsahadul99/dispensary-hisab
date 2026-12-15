import { useState } from "react";
import { ExpiryBadge, ScreenHeader } from "../../components/StatusBadge";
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
import { cashLedgerTypeLabelBangla } from "../../domain/cashLedger";
import { formatTaka } from "../../domain/money";
import {
  bucketExpiryEntries,
  severityOfHealthClass,
  type BatchHealthEntry,
} from "../../domain/stockHealth";

type ReportDetail =
  | "within30" | "within60" | "within90" | "expired" | "quarantine"
  | "low" | "cash" | "sales" | "purchases" | "due";

const DETAIL_KEYS: ReportDetail[] = [
  "within30","within60","within90","expired","quarantine",
  "low","cash","sales","purchases","due",
];

function BatchDetailList({ entries }: { entries: BatchHealthEntry[] }) {
  if (entries.length === 0)
    return <p className="rounded-xl bg-raised p-4 font-bold">এই তালিকায় কিছু নাই</p>;
  return (
    <div className="space-y-2">
      {entries.map((entry) => (
        <div key={entry.batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-raised px-4 py-3">
          <div>
            <p className="text-lg font-bold">
              {entry.product.brandName} {entry.product.strength} {entry.product.dosageForm}
            </p>
            <p className="text-base text-ink2 tabular-nums">
              ব্যাচ {entry.batch.batchNumber ?? "জানা নাই"} • সরবরাহকারী{" "}
              {entry.supplierName ?? "জানা নাই"} • কেনা মূল্য {formatTaka(entry.costValuePaisa)}
              {entry.daysRemaining !== null
                ? entry.daysRemaining >= 0
                  ? ` • ${entry.daysRemaining} দিন বাকি`
                  : ` • ${Math.abs(entry.daysRemaining)} দিন আগে মেয়াদ শেষ`
                : " • মেয়াদ জানা নাই"}
              {entry.isQuarantined ? " • কোয়ারেন্টিন (বিক্রি বন্ধ)" : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-card px-3 py-1.5 font-bold tabular-nums">{entry.stockLabel}</span>
            {entry.batch.expiryYearMonth ? (
              <ExpiryBadge severity={severityOfHealthClass(entry.healthClass)} expiryYearMonth={entry.batch.expiryYearMonth} />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReportsShellView({ onBack, initialDetail }: {
  onBack: () => void;
  initialDetail?: string | null;
}) {
  const [detail, setDetail] = useState<ReportDetail | null>(
    initialDetail && (DETAIL_KEYS as string[]).includes(initialDetail)
      ? (initialDetail as ReportDetail) : null,
  );
  const { data } = useLiveData(async () => {
    const [entries, rows, cash, todaySales, recentSales, purchases, balances] =
      await Promise.all([
        listBatchHealthEntries(), listStockRows(), getCashDayView(),
        listTodaySaleDetails(), listRecentSaleDetails(20),
        listPurchaseDetails(undefined, 20), listSupplierBalances(),
      ]);
    return { buckets: bucketExpiryEntries(entries), rows, cash, todaySales, recentSales, purchases, balances };
  }, []);

  const lowRows = data?.rows.filter((r) => r.isLowStock) ?? [];
  const dueRows = (data?.balances ?? []).filter((b) => b.balancePaisa !== 0);
  const totalDue = dueRows.reduce((s, b) => s + Math.max(0, b.balancePaisa), 0);
  const todayPurchases = (data?.purchases ?? []).filter(
    (p) => p.purchase.businessDate === data?.cash.businessDate,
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
    { key: "sales", title: "আজ নগদ বিক্রি", value: formatTaka(data.cash.summary.cashSalesPaisa),
      sub: `${data.todaySales.length}টি বিক্রি • ${data.cash.businessDate}` },
    { key: "purchases", title: "আজকের কেনা", value: `${todayPurchases.length}টি`,
      sub: formatTaka(todayPurchases.reduce((s, p) => s + p.purchase.totalBillPaisa, 0)) },
    { key: "due", title: "সরবরাহকারী বাকি", value: formatTaka(totalDue),
      sub: `${dueRows.filter((b) => b.balancePaisa > 0).length} জনের বাকি` },
  ] : [];

  const detailTitle = cards.find((c) => c.key === detail)?.title ?? "বিস্তারিত";

  return (
    <div className="space-y-4">
      <ScreenHeader title="রিপোর্ট" subtitle="কার্ডে ট্যাপ করলেই বিস্তারিত তালিকা" onBack={onBack} />
      {!data ? (
        <p className="rounded-2xl bg-card p-6 text-center font-bold">লোড হচ্ছে…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => (
              <button key={card.key} type="button"
                onClick={() => setDetail(detail === card.key ? null : card.key)}
                className={`rounded-2xl border-2 p-4 text-left ${detail === card.key ? "border-accent bg-accentsoft" : "border-line bg-card"}`}>
                <p className="text-base font-semibold text-ink2">{card.title}</p>
                <p className="mt-1 text-xl font-bold tabular-nums">{card.value}</p>
                <p className="text-base font-semibold text-ink3 tabular-nums">{card.sub}</p>
                <p className="mt-1 text-base font-bold text-accentdark">
                  {detail === card.key ? "বিস্তারিত বন্ধ করুন" : "বিস্তারিত দেখুন"}
                </p>
              </button>
            ))}
          </div>

          {detail ? (
            <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
              <h3 className="text-lg font-bold">{detailTitle} — বিস্তারিত</h3>
              {detail === "within30" ? <BatchDetailList entries={data.buckets.within30} /> : null}
              {detail === "within60" ? <BatchDetailList entries={data.buckets.within60} /> : null}
              {detail === "within90" ? <BatchDetailList entries={data.buckets.within90} /> : null}
              {detail === "expired" ? <BatchDetailList entries={data.buckets.expired} /> : null}
              {detail === "quarantine" ? (
                <BatchDetailList entries={[...data.buckets.quarantined,
                  ...data.buckets.unknownExpiry.filter((e) => !e.isQuarantined)]} />
              ) : null}

              {detail === "low" ? (
                lowRows.length === 0 ? (
                  <p className="rounded-xl bg-raised p-4 font-bold">স্টক কম ওষুধ নাই</p>
                ) : (
                  <div className="space-y-2">
                    {lowRows.map((row) => (
                      <div key={row.product.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-raised px-4 py-3">
                        <div>
                          <p className="text-lg font-bold">{row.product.brandName} {row.product.strength}</p>
                          <p className="text-base text-ink2 tabular-nums">
                            {row.product.genericName} • সতর্কতা সীমা {row.product.lowStockThresholdBaseUnits} পিস
                            • মেয়াদ {row.nearestExpiry ?? "জানা নাই"}
                          </p>
                        </div>
                        <span className="rounded-xl bg-card px-3 py-1.5 font-bold text-dangerink tabular-nums">{row.stockLabel}</span>
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {detail === "cash" ? (
                data.cash.events.length === 0 ? (
                  <p className="rounded-xl bg-raised p-4 font-bold">আজ কোনো ক্যাশ এন্ট্রি নাই</p>
                ) : (
                  <div className="space-y-2">
                    {data.cash.events.map((event) => (
                      <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised px-4 py-3">
                        <span className="font-bold">
                          {cashLedgerTypeLabelBangla(event.type)}
                          {event.note ? <span className="font-semibold text-ink2"> — {event.note}</span> : null}
                          <span className="block text-base font-medium text-ink3">
                            {new Date(event.createdAt).toLocaleString("bn-BD")}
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
                data.recentSales.length === 0 ? (
                  <p className="rounded-xl bg-raised p-4 font-bold">এখনো বিক্রি নাই</p>
                ) : (
                  <div className="space-y-2">
                    {data.recentSales.map(({ sale, items, profitPaisa }) => (
                      <div key={sale.id} className="rounded-xl bg-raised px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold tabular-nums">
                            {sale.businessDate} • {new Date(sale.createdAt).toLocaleTimeString("bn-BD")}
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
                            <li key={item.id} className="flex justify-between gap-2">
                              <span>{item.productNameSnapshot} × {item.quantityBaseUnits} ({item.soldAs})</span>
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
                data.purchases.length === 0 ? (
                  <p className="rounded-xl bg-raised p-4 font-bold">এখনো কেনা নাই</p>
                ) : (
                  <div className="space-y-2">
                    {data.purchases.map(({ purchase, supplierName, lines }) => (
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
                        <p className="text-base text-ink2 tabular-nums">
                          নগদ দেওয়া {formatTaka(purchase.cashPaidPaisa)} • বাকি {formatTaka(purchase.duePaisa)}
                          {purchase.transportExpensePaisa > 0 ? ` • যাতায়াত ${formatTaka(purchase.transportExpensePaisa)}` : ""}
                        </p>
                        {lines.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-base text-ink2 tabular-nums">
                            {lines.map(({ item, productName, quantityLabel }) => (
                              <li key={item.id} className="flex justify-between gap-2">
                                <span>{productName} • {quantityLabel} • মেয়াদ {item.expiryYearMonth || "জানা নাই"}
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

              {detail === "due" ? (
                dueRows.length === 0 ? (
                  <p className="rounded-xl bg-raised p-4 font-bold">কারো বাকি নাই</p>
                ) : (
                  <div className="space-y-2">
                    {dueRows.map((row) => (
                      <div key={row.supplierId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised px-4 py-3">
                        <div>
                          <p className="text-lg font-bold">{row.name}</p>
                          <p className="text-base text-ink2">
                            {row.phone ? `ফোন ${row.phone} • ` : ""}
                            {row.oldestDueAt
                              ? `সবচেয়ে পুরানো বাকি ${new Date(row.oldestDueAt).toLocaleDateString("bn-BD")}`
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
