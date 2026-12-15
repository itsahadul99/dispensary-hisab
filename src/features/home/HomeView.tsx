import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Calculator,
  ClipboardList,
  PackagePlus,
  Settings,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { BigActionTile } from '../../components/BigActionTile';
import { formatTaka } from '../../domain/money';
import { getHomeCounts } from '../../db/repositories';
import { useLiveData } from '../../db/useLiveData';
import type { AppScreen } from '../../domain/types';

interface HomeViewProps {
  onNavigate: (screen: AppScreen) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  const { data: counts } = useLiveData(() => getHomeCounts());
  return (
    <div className="space-y-6">
      {/* Four primary big buttons per Section 4.1 & Section 6 */}
      <section aria-label="প্রধান কাজ">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <BigActionTile
            title="বিক্রি"
            subtitle="পিস, স্ট্রিপ বা বক্স বিক্রি"
            shortcut="F2"
            tone="teal"
            icon={<ShoppingBag className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate('sale')}
          />
          <BigActionTile
            title="স্টক"
            subtitle="খোলা ও সিল করা স্টক"
            shortcut="F3"
            tone="indigo"
            icon={<Boxes className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate('stock')}
          />
          <BigActionTile
            title="কেনা"
            subtitle="SR ডেলিভারি বা নিজে কেনা"
            shortcut="F4"
            tone="amber"
            icon={<PackagePlus className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate('purchase')}
          />
          <BigActionTile
            title="আজকের হিসাব"
            subtitle="ক্যাশ ড্রয়ার, খরচ ও দিন শেষ"
            tone="emerald"
            icon={<Calculator className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate('cash')}
          />
        </div>
      </section>

      {/* Today summary cards per Section 13 */}
      <section aria-label="আজকের সারসংক্ষেপ">
        <h2 className="mb-3 text-base font-bold text-slate-800">
          আজকের সংক্ষিপ্ত হিসাব
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-medium text-slate-500">আজকের নগদ বিক্রি</p>
            <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
              {formatTaka(0)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-medium text-slate-500">ড্রয়ারে থাকার কথা</p>
            <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
              {formatTaka(0)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-medium text-slate-500">সরবরাহকারী বাকি</p>
            <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
              {formatTaka(counts?.supplierDueTotalPaisa ?? 0)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <p className="text-xs font-medium text-slate-500">আজকের আনুমানিক লাভ</p>
            <p className="mt-1 text-xl font-bold text-teal-700 tabular-nums">
              {formatTaka(0)}
            </p>
          </div>
        </div>
      </section>

      {/* Alerts on Home per Section 4.1 */}
      <section aria-label="সতর্কতা">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">জরুরি নোটিশ</h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="flex min-h-12 items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100"
            >
              <span className="text-sm font-semibold text-slate-800">
                মেয়াদ কাছে (৩০/৬০/৯০ দিন)
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                {counts?.nearExpiryCount ?? 0} টি
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="flex min-h-12 items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100"
            >
              <span className="text-sm font-semibold text-slate-800">
                স্টক কম / কেনার তালিকা
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                {counts?.lowStockCount ?? 0} টি
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="flex min-h-12 items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100"
            >
              <span className="text-sm font-semibold text-slate-800">
                সরবরাহকারী বাকি আছে
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                {counts?.supplierDueCount ?? 0} জন
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('purchase')}
              className="flex min-h-12 items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100"
            >
              <span className="text-sm font-semibold text-slate-800">
                কেনা এন্ট্রি বাকি আছে
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-700 tabular-nums">
                {counts?.pendingPurchaseCount ?? 0} টি
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Secondary quick links */}
      <section aria-label="অন্যান্য অপশন">
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('suppliers')}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-100"
          >
            <Users className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>সরবরাহকারী</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-100"
          >
            <BarChart3 className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>রিপোর্ট</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-100"
          >
            <Settings className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>সেটিংস</span>
          </button>
        </div>
      </section>

      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <ClipboardList className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
        <span>
          ধাপ ৪: কেনা ও সরবরাহকারী বাকি চালু। ওষুধ {counts?.productCount ?? 0} টি, স্টক মূল্য {formatTaka(counts?.stockValueCostPaisa ?? 0)}।
        </span>
      </div>
    </div>
  );
}
