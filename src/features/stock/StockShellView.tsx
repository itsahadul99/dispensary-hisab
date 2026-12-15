import { ExpiryBadge, PhaseBanner, ScreenHeader } from '../../components/StatusBadge';
import { evaluateExpiry } from '../../domain/expiry';
import { formatTaka } from '../../domain/money';
import { formatStockDisplay } from '../../domain/units';

interface StockShellViewProps {
  onBack: () => void;
}

export function StockShellView({ onBack }: StockShellViewProps) {
  const sampleItems = [
    {
      name: 'Napa 500 mg Tablet',
      company: 'Beximco',
      total: 117,
      loose: 7,
      piecesPerStrip: 10,
      mrpStripPaisa: 1200,
      expiry: '2027-03',
    },
    {
      name: 'Seclo 20 mg Capsule',
      company: 'Square',
      total: 42,
      loose: 2,
      piecesPerStrip: 10,
      mrpStripPaisa: 6000,
      expiry: '2027-02',
    },
    {
      name: 'Napa Syrup 60 ml',
      company: 'Beximco',
      total: 8,
      loose: 0,
      piecesPerStrip: 1,
      mrpStripPaisa: 3500,
      expiry: '2027-01',
    },
  ];

  const today = new Date('2026-12-15T00:00:00.000Z');

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="স্টক"
        subtitle="সিল করা স্ট্রিপ, খোলা পিস ও মেয়াদ তালিকা"
        onBack={onBack}
      />

      <PhaseBanner
        title="ধাপ ১ — স্টক স্ক্রিন কাঠামো"
        description="এখানে প্রতিটি ওষুধের সিল করা স্ট্রিপ ও খোলা পিস আলাদাভাবে এবং মেয়াদের রঙ+লেখা সতর্কতাসহ দেখানো হবে। ধাপ ২-এ শুরুর স্টক এন্ট্রি ও পূর্ণ ডাটাবেস যুক্ত হবে।"
      />

      <div className="space-y-3">
        {sampleItems.map((item) => {
          const stock = formatStockDisplay(
            item.total,
            item.loose,
            item.piecesPerStrip,
            item.piecesPerStrip === 1 ? 'bottle' : 'piece',
          );
          const expiryInfo = evaluateExpiry(item.expiry, today);

          return (
            <div
              key={item.name}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
            >
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {item.name}
                </h3>
                <p className="text-sm text-slate-600">
                  {item.company} • MRP: {formatTaka(item.mrpStripPaisa)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-xl bg-indigo-50 px-3 py-1.5 text-sm font-bold text-indigo-900 tabular-nums">
                  {stock.label}
                </span>
                <ExpiryBadge
                  severity={expiryInfo.severity}
                  expiryYearMonth={item.expiry}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
