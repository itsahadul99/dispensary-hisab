import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import {
  ExpiryBadge,
  PhaseBanner,
  ScreenHeader,
} from '../../components/StatusBadge';
import { evaluateExpiry } from '../../domain/expiry';
import {
  applyRounding,
  calculatePiecePricePaisa,
  evaluateCashPayment,
  formatTaka,
  takaToPaisa,
  type RoundingMode,
} from '../../domain/money';
import { allocateSale } from '../../domain/saleAllocation';
import type { Batch, Product, SaleUnit } from '../../domain/types';
import { formatStockDisplay } from '../../domain/units';

interface SaleShellViewProps {
  onBack: () => void;
}

const SAMPLE_PRODUCT: Product = {
  id: 'demo-napa-500',
  brandName: 'Napa',
  genericName: 'Paracetamol',
  strength: '500 mg',
  dosageForm: 'Tablet',
  company: 'Beximco',
  baseUnit: 'piece',
  piecesPerStrip: 10,
  stripsPerBox: 10,
  defaultMrpPerStripPaisa: 1200,
  defaultMrpPerBaseUnitPaisa: 120,
  lowStockThresholdBaseUnits: 50,
  isAntibiotic: false,
  isPrescriptionOnly: false,
  isControlled: false,
  storageType: 'normal',
  aliases: ['nepa', 'paracitamol'],
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const INITIAL_BATCHES: Batch[] = [
  {
    id: 'batch-a',
    productId: 'demo-napa-500',
    supplierId: 'sup-1',
    batchNumber: 'NP-2703',
    expiryYearMonth: '2027-03',
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 105,
    quantityBaseUnits: 117, // 11 strip + 7 loose piece
    looseQuantityBaseUnits: 7,
    status: 'active',
    purchaseId: 'pur-1',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'batch-b',
    productId: 'demo-napa-500',
    supplierId: 'sup-1',
    batchNumber: 'NP-2712',
    expiryYearMonth: '2027-12',
    mrpPerStripPaisa: 1200,
    mrpPerBaseUnitPaisa: 120,
    costPerBaseUnitPaisa: 105,
    quantityBaseUnits: 100, // 10 strip
    looseQuantityBaseUnits: 0,
    status: 'active',
    purchaseId: 'pur-2',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

export function SaleShellView({ onBack }: SaleShellViewProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchText, setSearchText] = useState('');
  const [unit, setUnit] = useState<SaleUnit>('piece');
  const [qty, setQty] = useState<number>(3);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('exact');
  const [customerGaveText, setCustomerGaveText] = useState('10');

  useEffect(() => {
    // Section 6: Search box must be ready when sale screen opens.
    searchRef.current?.focus();
  }, []);

  const totalStock = INITIAL_BATCHES.reduce(
    (s, b) => s + b.quantityBaseUnits,
    0,
  );
  const totalLoose = INITIAL_BATCHES.reduce(
    (s, b) => s + b.looseQuantityBaseUnits,
    0,
  );
  const stockDisplay = formatStockDisplay(
    totalStock,
    totalLoose,
    SAMPLE_PRODUCT.piecesPerStrip,
    SAMPLE_PRODUCT.baseUnit,
  );
  const piecePricePaisa = calculatePiecePricePaisa(
    SAMPLE_PRODUCT.defaultMrpPerStripPaisa,
    SAMPLE_PRODUCT.defaultMrpPerBaseUnitPaisa,
    SAMPLE_PRODUCT.piecesPerStrip,
  );

  const allocationPreview = useMemo(() => {
    return allocateSale({
      product: SAMPLE_PRODUCT,
      batches: INITIAL_BATCHES,
      quantity: qty,
      unit,
      asOfDate: new Date('2026-12-15T00:00:00.000Z'),
    });
  }, [qty, unit]);

  const rounding = useMemo(() => {
    const raw = allocationPreview.ok ? allocationPreview.totalMrpPaisa : 0;
    return applyRounding(raw, roundingMode);
  }, [allocationPreview, roundingMode]);

  const cashEval = useMemo(() => {
    let gavePaisa = 0;
    try {
      gavePaisa = takaToPaisa(customerGaveText || '0');
    } catch {
      gavePaisa = 0;
    }
    return evaluateCashPayment(rounding.finalTotalPaisa, Math.max(0, gavePaisa));
  }, [rounding.finalTotalPaisa, customerGaveText]);

  const firstBatchExpiry = evaluateExpiry(
    INITIAL_BATCHES[0].expiryYearMonth,
    new Date('2026-12-15T00:00:00.000Z'),
  );

  return (
    <div className="space-y-4">
      <ScreenHeader
        title="বিক্রি"
        subtitle="দ্রুত পিস, স্ট্রিপ বা বক্স বিক্রি (নগদ)"
        onBack={onBack}
      />

      {/* Ready-to-type search input per Section 6 */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="ওষুধের নাম, জেনেরিক বা কোম্পানি লিখুন (যেমন: Napa, Seclo)..."
          className="min-h-14 w-full rounded-2xl border-2 border-teal-600 bg-white pr-4 pl-12 text-base font-medium text-slate-900 shadow-xs placeholder:text-slate-400 focus:ring-4 focus:ring-teal-200 focus:outline-none"
        />
      </div>

      <PhaseBanner
        title="ধাপ ১ — বিক্রি স্ক্রিন ও কাট-স্ট্রিপ হিসাব প্রিভিউ"
        description="নিচে একটি ডেমো উদাহরণ দিয়ে পিস/স্ট্রিপ/বক্স FEFO বরাদ্দ ও নগদ টাকার হিসাব সরাসরি দেখানো হয়েছে। ধাপ ২-এ স্থানীয় ডাটাবেস যুক্ত হলে সব ওষুধ খোঁজা ও সেভ করা যাবে।"
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Product + quantity picker */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xl font-extrabold text-slate-900">
                {SAMPLE_PRODUCT.brandName} {SAMPLE_PRODUCT.strength}{' '}
                {SAMPLE_PRODUCT.dosageForm}
              </h3>
              <p className="text-sm text-slate-600">
                {SAMPLE_PRODUCT.genericName} • {SAMPLE_PRODUCT.company}
              </p>
            </div>
            <ExpiryBadge
              severity={firstBatchExpiry.severity}
              expiryYearMonth={INITIAL_BATCHES[0].expiryYearMonth}
            />
          </div>

          <div className="flex flex-wrap gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <div>
              <span className="text-slate-500">মোট স্টক: </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {stockDisplay.label}
              </span>
            </div>
            <div>
              <span className="text-slate-500">১ পিস: </span>
              <span className="font-bold text-teal-700 tabular-nums">
                {formatTaka(piecePricePaisa)}
              </span>
            </div>
            <div>
              <span className="text-slate-500">১ স্ট্রিপ: </span>
              <span className="font-bold text-teal-700 tabular-nums">
                {formatTaka(SAMPLE_PRODUCT.defaultMrpPerStripPaisa ?? 0)}
              </span>
            </div>
          </div>

          {/* Quick quantity buttons per Section 9.1 */}
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-slate-500 uppercase">
              দ্রুত পরিমাণ
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[
                { label: '১ পিস', q: 1, u: 'piece' as SaleUnit },
                { label: '২ পিস', q: 2, u: 'piece' as SaleUnit },
                { label: '৩ পিস', q: 3, u: 'piece' as SaleUnit },
                { label: '৫ পিস', q: 5, u: 'piece' as SaleUnit },
                { label: '১ স্ট্রিপ', q: 1, u: 'strip' as SaleUnit },
              ].map((btn) => {
                const active = qty === btn.q && unit === btn.u;
                return (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => {
                      setQty(btn.q);
                      setUnit(btn.u);
                    }}
                    className={`min-h-12 rounded-xl border px-3 text-sm font-bold transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">
                পরিমাণ
              </span>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Number.parseInt(e.target.value || '1', 10)))
                }
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-bold tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">
                একক
              </span>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as SaleUnit)}
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-semibold"
              >
                <option value="piece">পিস (piece)</option>
                <option value="strip">স্ট্রিপ (strip)</option>
                <option value="box">বক্স (box)</option>
              </select>
            </label>
          </div>

          {/* FEFO allocation preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
            {allocationPreview.ok ? (
              <div className="space-y-1.5">
                <p className="font-bold text-slate-800">
                  FEFO ব্যাচ হিসাব ({allocationPreview.requestedBaseUnits} পিস):
                </p>
                {allocationPreview.allocations.map((a) => (
                  <div
                    key={a.batchId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">
                      মেয়াদ {a.expiryYearMonth}: {a.quantityBaseUnits} পিস নেওয়া হবে
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      থাকবে: {formatStockDisplay(a.newTotalBaseUnits, a.newLooseBaseUnits, 10, 'piece').label}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="font-bold text-amber-800">
                {allocationPreview.messageBangla}
              </p>
            )}
          </div>
        </div>

        {/* Cash summary panel */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-5">
          <h3 className="text-lg font-bold text-slate-900">নগদ হিসাব</h3>

          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">মোট দাম</span>
              <span className="font-bold tabular-nums">
                {formatTaka(
                  allocationPreview.ok ? allocationPreview.totalMrpPaisa : 0,
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">রাউন্ডিং সমন্বয়</span>
              <span className="font-semibold tabular-nums">
                {rounding.roundingAdjustmentPaisa >= 0 ? '+' : ''}
                {formatTaka(rounding.roundingAdjustmentPaisa)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-extrabold text-slate-900">
              <span>চূড়ান্ত বিল</span>
              <span className="text-teal-700 tabular-nums">
                {formatTaka(rounding.finalTotalPaisa)}
              </span>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-600">
              রাউন্ডিং
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['exact', 'সঠিক'],
                  ['round_down', 'কম টাকা'],
                  ['round_up', 'বেশি টাকা'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRoundingMode(mode)}
                  className={`min-h-12 rounded-xl border px-2 text-xs font-bold ${
                    roundingMode === mode
                      ? 'border-teal-700 bg-teal-50 text-teal-800'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">
              ক্রেতা দিলেন (টাকা)
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={customerGaveText}
              onChange={(e) => setCustomerGaveText(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-slate-300 px-3 text-lg font-bold tabular-nums"
            />
          </label>

          <div className="rounded-xl bg-emerald-50 p-3">
            {cashEval.ok ? (
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-emerald-900">
                  ফেরত দেবেন
                </span>
                <span className="text-xl font-extrabold text-emerald-800 tabular-nums">
                  {formatTaka(cashEval.changePaisa)}
                </span>
              </div>
            ) : (
              <p className="text-sm font-bold text-red-700">
                {cashEval.errorBangla} (আরো {formatTaka(cashEval.shortfallPaisa)})
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
