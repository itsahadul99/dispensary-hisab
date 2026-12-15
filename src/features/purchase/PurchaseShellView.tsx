import { useState } from 'react';
import { Truck, UserCheck } from 'lucide-react';
import { PhaseBanner, ScreenHeader } from '../../components/StatusBadge';
import { formatTaka, takaToPaisa } from '../../domain/money';
import { calculatePurchaseLineCost } from '../../domain/supplierDue';

interface PurchaseShellViewProps {
  onBack: () => void;
}

export function PurchaseShellView({ onBack }: PurchaseShellViewProps) {
  const [mode, setMode] = useState<'sr' | 'self'>('sr');
  const [paidStrips, setPaidStrips] = useState(10);
  const [freeStrips, setFreeStrips] = useState(1);
  const [costTaka, setCostTaka] = useState('1000');

  let lineCostPaisa = 0;
  try {
    lineCostPaisa = Math.max(0, takaToPaisa(costTaka || '0'));
  } catch {
    lineCostPaisa = 0;
  }

  const bonusCalc = calculatePurchaseLineCost({
    pack: { baseUnit: 'piece', piecesPerStrip: 10, stripsPerBox: 10 },
    paidQuantity: Math.max(1, paidStrips),
    paidUnit: 'strip',
    freeQuantity: Math.max(0, freeStrips),
    freeUnit: 'strip',
    lineTotalCostPaisa: lineCostPaisa,
  });

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="কেনা"
        subtitle="SR ডেলিভারি ও নিজে কেনার হিসাব"
        onBack={onBack}
      />

      {/* Two purchase modes only per Section 10.1 */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setMode('sr')}
          className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 px-4 text-base font-bold transition ${
            mode === 'sr'
              ? 'border-amber-600 bg-amber-50 text-amber-950'
              : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <Truck className="h-5 w-5" aria-hidden="true" />
          <span>SR দিয়ে গেল</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('self')}
          className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 px-4 text-base font-bold transition ${
            mode === 'self'
              ? 'border-amber-600 bg-amber-50 text-amber-950'
              : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          <UserCheck className="h-5 w-5" aria-hidden="true" />
          <span>নিজে কিনে আনলাম</span>
        </button>
      </div>

      <PhaseBanner
        title={
          mode === 'sr'
            ? 'ধাপ ১ — SR ডেলিভারি মোড প্রস্তুত'
            : 'ধাপ ১ — নিজে কেনা মোড প্রস্তুত'
        }
        description="ধাপ ৪-এ পূর্ণ কেনা এন্ট্রি, মেয়াদ যাচাই, দ্রুত রিসিভ (pending_entry) ও সরবরাহকারী বাকি যুক্ত হবে। নিচে বোনাস সহ কার্যকর ক্রয়মূল্যের হিসাব যাচাই করুন।"
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <h3 className="mb-3 text-base font-bold text-slate-900">
          বোনাস ও ক্রয়মূল্য ক্যালকুলেটর (ধাপ ১ লজিক)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              কেনা স্ট্রিপ
            </span>
            <input
              type="number"
              min={1}
              value={paidStrips}
              onChange={(e) =>
                setPaidStrips(Math.max(1, Number.parseInt(e.target.value || '1', 10)))
              }
              className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-bold tabular-nums"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              ফ্রি / বোনাস স্ট্রিপ
            </span>
            <input
              type="number"
              min={0}
              value={freeStrips}
              onChange={(e) =>
                setFreeStrips(Math.max(0, Number.parseInt(e.target.value || '0', 10)))
              }
              className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-bold tabular-nums"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              মোট বিল (টাকা)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={costTaka}
              onChange={(e) => setCostTaka(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-bold tabular-nums"
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-slate-500">মোট পিস যোগ হবে</p>
            <p className="font-bold text-slate-900 tabular-nums">
              {bonusCalc.totalBaseUnits} piece
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">প্রতি স্ট্রিপ খরচ</p>
            <p className="font-bold text-amber-800 tabular-nums">
              {formatTaka(bonusCalc.effectiveCostPerStripPaisa ?? 0)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">প্রতি পিস খরচ</p>
            <p className="font-bold text-slate-900 tabular-nums">
              {formatTaka(bonusCalc.costPerBaseUnitPaisa)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
