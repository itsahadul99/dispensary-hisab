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
} from "lucide-react";
import { BackupNudge } from "../../components/BackupNudge";
import { BigActionTile } from "../../components/BigActionTile";
import { SensitiveValue } from "../../components/SensitiveValue";
import { formatTaka } from "../../domain/money";
import { getHomeCounts } from "../../db/repositories";
import { getMetaValue } from "../../db/eventService";
import { getTodaySummary } from "../../db/historyService";
import {
  FIRST_RUN_CHECKLIST,
  checklistProgress,
  parseChecklistState,
} from "../../sync/eventLedger";
import { useLiveData } from "../../db/useLiveData";
import type { AppScreen } from "../../domain/types";

interface HomeViewProps {
  onNavigate: (screen: AppScreen, detail?: string) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  const { data: counts } = useLiveData(() => getHomeCounts());
  const { data: today } = useLiveData(() => getTodaySummary());
  const { data: firstRun } = useLiveData(async () => ({
    raw: await getMetaValue("firstRunChecklist"),
  }));
  const setup = checklistProgress(
    FIRST_RUN_CHECKLIST,
    parseChecklistState(firstRun?.raw),
  );
  return (
    <div className="space-y-6">
      {/* Four primary big buttons per Section 4.1 & Section 6 */}
      <section aria-label="প্রধান কাজ">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="col-span-2 sm:col-span-1">
            <BigActionTile
              title="বিক্রি"
              subtitle="পিস, স্ট্রিপ বা বক্স বিক্রি"
              shortcut="F2"
              tone="teal"
              icon={<ShoppingBag className="h-7 w-7" aria-hidden="true" />}
              onClick={() => onNavigate("sale")}
            />
          </div>
          <BigActionTile
            title="স্টক"
            subtitle="খোলা ও সিল করা স্টক"
            shortcut="F3"
            tone="indigo"
            icon={<Boxes className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate("stock")}
          />
          <BigActionTile
            title="কেনা"
            subtitle="SR ডেলিভারি বা নিজে কেনা"
            shortcut="F4"
            tone="amber"
            icon={<PackagePlus className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate("purchase")}
          />
          <BigActionTile
            title="আজকের হিসাব"
            subtitle="ক্যাশ ড্রয়ার, খরচ ও দিন শেষ"
            tone="emerald"
            icon={<Calculator className="h-7 w-7" aria-hidden="true" />}
            onClick={() => onNavigate("cash")}
          />
        </div>
      </section>

      <BackupNudge />

      {firstRun && setup.done < setup.total ? (
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-warnbg px-4 py-3 text-left"
        >
          <span className="text-lg font-bold text-warnink">
            প্রথম সেটআপ বাকি আছে — দোকানের নাম, Demo মুছা, প্রথম স্টক
          </span>
          <span className="shrink-0 text-lg font-bold text-warnink tabular-nums">
            {setup.done}/{setup.total}
          </span>
        </button>
      ) : null}

      {/* Today summary cards per Section 13 */}
      <section aria-label="আজকের সারসংক্ষেপ">
        <h2 className="mb-3 text-base font-bold text-ink">
          আজকের সংক্ষিপ্ত হিসাব
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate("reports", "sales")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">আজকের নগদ বিক্রি</p>
            <p className="mt-1 text-3xl font-bold text-ink tabular-nums">
              {formatTaka(today?.cashSalesPaisa ?? 0)}
            </p>
            <p className="text-base font-semibold text-accentdark">
              {today?.saleCount ?? 0}টি বিক্রি — বিস্তারিত দেখুন
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("cash")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">ড্রয়ারে থাকার কথা</p>
            <p className="mt-1 text-3xl font-bold text-accentdark tabular-nums">
              {formatTaka(today?.expectedCashPaisa ?? 0)}
            </p>
            <p className="text-base font-semibold text-accentdark">
              আজকের হিসাব দেখুন
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("suppliers")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">সরবরাহকারী বাকি</p>
            <p className="mt-1 text-3xl font-bold text-warnink tabular-nums">
              <SensitiveValue>{formatTaka(counts?.supplierDueTotalPaisa ?? 0)}</SensitiveValue>
            </p>
            <p className="text-base font-semibold text-accentdark">
              {counts?.supplierDueCount ?? 0} জনের বাকি — বিস্তারিত দেখুন
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("reports", "sales")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">আজকের আনুমানিক লাভ</p>
            <p className="mt-1 text-3xl font-bold text-accentdark tabular-nums">
              <SensitiveValue>{formatTaka(today?.profitPaisa ?? 0)}</SensitiveValue>
            </p>
            <p className="text-base font-semibold text-accentdark">
              কোন বিক্রিতে কত — বিস্তারিত দেখুন
            </p>
          </button>
        </div>
      </section>

      {/* Alerts on Home per Section 4.1 */}
      <section aria-label="সতর্কতা">
        <div className="rounded-2xl border border-line bg-card p-4 ">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle
              className="h-6 w-6 text-warnink"
              aria-hidden="true"
            />
            <h2 className="text-base font-bold text-ink">জরুরি নোটিশ</h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate("stock", "near_expiry")}
              className="flex min-h-12 items-center justify-between rounded-xl bg-raised px-4 py-3 text-left transition-colors hover:bg-raised"
            >
              <span className="text-base font-semibold text-ink">
                মেয়াদ কাছে (৩০/৬০/৯০ দিন)
              </span>
              <span className="text-xl font-bold text-ink tabular-nums">
                {counts?.nearExpiryCount ?? 0} টি
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("stock", "low")}
              className="flex min-h-12 items-center justify-between rounded-xl bg-raised px-4 py-3 text-left transition-colors hover:bg-raised"
            >
              <span className="text-base font-semibold text-ink">
                স্টক কম / কেনার তালিকা
              </span>
              <span className="text-xl font-bold text-ink tabular-nums">
                {counts?.lowStockCount ?? 0} টি
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("suppliers")}
              className="flex min-h-12 items-center justify-between rounded-xl bg-raised px-4 py-3 text-left transition-colors hover:bg-raised"
            >
              <span className="text-base font-semibold text-ink">
                সরবরাহকারী বাকি আছে
              </span>
              <span className="text-xl font-bold text-ink tabular-nums">
                {counts?.supplierDueCount ?? 0} জন
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("purchase")}
              className="flex min-h-12 items-center justify-between rounded-xl bg-raised px-4 py-3 text-left transition-colors hover:bg-raised"
            >
              <span className="text-base font-semibold text-ink">
                কেনা এন্ট্রি বাকি আছে
              </span>
              <span className="text-xl font-bold text-ink tabular-nums">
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
            onClick={() => onNavigate("suppliers")}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-line bg-card px-3 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised"
          >
            <Users className="h-6 w-6 text-accentdark" aria-hidden="true" />
            <span>সরবরাহকারী</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("reports")}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-line bg-card px-3 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised"
          >
            <BarChart3 className="h-6 w-6 text-accentdark" aria-hidden="true" />
            <span>রিপোর্ট</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-line bg-card px-3 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised"
          >
            <Settings className="h-6 w-6 text-accentdark" aria-hidden="true" />
            <span>সেটিংস</span>
          </button>
        </div>
      </section>

      <button
        type="button"
        onClick={() => onNavigate("stock")}
        className="flex w-full items-center gap-2 rounded-xl border border-line bg-card px-4 py-3 text-left text-base text-ink2"
      >
        <ClipboardList
          className="h-4 w-4 shrink-0 text-accentdark"
          aria-hidden="true"
        />
        <span>
          ওষুধ {counts?.productCount ?? 0} টি, স্টক মূল্য{" "}
          {formatTaka(counts?.stockValueCostPaisa ?? 0)}। স্টক দেখতে ট্যাপ করুন।
        </span>
      </button>
    </div>
  );
}
