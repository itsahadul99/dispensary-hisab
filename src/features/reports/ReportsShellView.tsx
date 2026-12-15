import { ScreenHeader } from "../../components/StatusBadge";
import { getCashDayView } from "../../db/cashService";
import { listStockRows } from "../../db/repositories";
import { listBatchHealthEntries } from "../../db/stockService";
import { useLiveData } from "../../db/useLiveData";
import { formatTaka } from "../../domain/money";
import { bucketExpiryEntries } from "../../domain/stockHealth";

export function ReportsShellView({ onBack }: { onBack: () => void }) {
  const { data } = useLiveData(async () => {
    const [entries, rows, cash] = await Promise.all([
      listBatchHealthEntries(),
      listStockRows(),
      getCashDayView(),
    ]);
    return { buckets: bucketExpiryEntries(entries), rows, cash };
  }, []);

  const cards = data
    ? [
        {
          title: "মেয়াদ ৩০ দিনের মধ্যে",
          value: `${data.buckets.within30.length} ব্যাচ`,
          sub: formatTaka(
            data.buckets.within30.reduce((s, e) => s + e.costValuePaisa, 0),
          ),
        },
        {
          title: "মেয়াদ ৬০ দিনের মধ্যে",
          value: `${data.buckets.within60.length} ব্যাচ`,
          sub: formatTaka(
            data.buckets.within60.reduce((s, e) => s + e.costValuePaisa, 0),
          ),
        },
        {
          title: "মেয়াদ ৯০ দিনের মধ্যে",
          value: `${data.buckets.within90.length} ব্যাচ`,
          sub: formatTaka(data.buckets.nearExpiryValuePaisa),
        },
        {
          title: "মেয়াদ শেষ স্টক",
          value: `${data.buckets.expired.length} ব্যাচ`,
          sub: formatTaka(data.buckets.expiredValuePaisa),
        },
        {
          title: "কোয়ারেন্টিন স্টক",
          value: `${data.buckets.quarantined.length} ব্যাচ`,
          sub: "বিক্রি বন্ধ",
        },
        {
          title: "স্টক কম ওষুধ",
          value: `${data.rows.filter((r) => r.isLowStock).length}টি`,
          sub: "কেনার তালিকায় যাবে",
        },
        {
          title: "আজ ড্রয়ারে থাকার কথা",
          value: formatTaka(data.cash.summary.expectedCashPaisa),
          sub: data.cash.dayClose ? "দিন শেষ সেভ আছে" : "দিন শেষ বাকি",
        },
        {
          title: "আজ নগদ বিক্রি",
          value: formatTaka(data.cash.summary.cashSalesPaisa),
          sub: data.cash.businessDate,
        },
      ]
    : [];

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="রিপোর্ট"
        subtitle="মেয়াদ, স্টক ও ক্যাশের সারাংশ"
        onBack={onBack}
      />
      {!data ? (
        <p className="rounded-2xl bg-card p-6 text-center font-bold">
          লোড হচ্ছে…
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-line bg-card p-4 "
            >
              <p className="text-base font-semibold text-ink2">{card.title}</p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                {card.value}
              </p>
              <p className="text-base font-semibold text-ink3 tabular-nums">
                {card.sub}
              </p>
            </div>
          ))}
        </div>
      )}
      <p className="text-base font-semibold text-ink2">
        বিস্তারিত তালিকা স্টক স্ক্রিনের ফিল্টারে (মেয়াদ কাছে / মেয়াদ শেষ /
        কোয়ারেন্টিন) আর ক্যাশ লেজার আজকের হিসাবে পাবেন।
      </p>
    </div>
  );
}
