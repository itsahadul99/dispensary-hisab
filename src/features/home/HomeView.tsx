import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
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
import { getHomeCounts, getSetupFacts } from "../../db/repositories";
import { getMetaValue } from "../../db/eventService";
import { getTodaySummary } from "../../db/historyService";
import {
  deriveFirstRunChecklist,
  FIRST_RUN_CHECKLIST,
  checklistProgress,
  parseChecklistState,
} from "../../sync/eventLedger";
import { useLiveData } from "../../db/useLiveData";
import type { AppScreen } from "../../domain/types";
import { useState } from "react";
import {
  OnboardingWizard,
  OpeningCashPrompt,
} from "../../components/Onboarding";
import {
  deriveStartSteps,
  needsOnboardingWizard,
  openingCashState,
  startStepsComplete,
} from "../../domain/onboarding";

interface HomeViewProps {
  onNavigate: (screen: AppScreen, detail?: string) => void;
}

export function HomeView({ onNavigate }: HomeViewProps) {
  const { data: counts } = useLiveData(() => getHomeCounts());
  const { data: today } = useLiveData(() => getTodaySummary());
  const { data: firstRun } = useLiveData(async () => ({
    raw: await getMetaValue("firstRunChecklist"),
    facts: await getSetupFacts(),
  }));
  const setup = checklistProgress(
    FIRST_RUN_CHECKLIST,
    firstRun
      ? deriveFirstRunChecklist(
          firstRun.facts,
          parseChecklistState(firstRun.raw),
        )
      : {},
  );
  const [wizardDismissed, setWizardDismissed] = useState(false);
  const [openingDismissed, setOpeningDismissed] = useState(false);
  const facts = firstRun?.facts;
  const showWizard =
    Boolean(facts) && !wizardDismissed && needsOnboardingWizard(facts!);
  const openingState = facts ? openingCashState(facts) : "done";
  const showOpeningPrompt =
    Boolean(facts) &&
    !showWizard &&
    !openingDismissed &&
    openingState === "prompt" &&
    // Only nag shops that are actually set up; fresh installs got the wizard.
    (facts!.onboardingDone || Boolean(facts!.shopName.trim()));
  const startSteps = facts ? deriveStartSteps(facts) : [];
  const drawerNegative = (today?.expectedCashPaisa ?? 0) < 0;
  const attention = [
    {
      label: "মেয়াদ কাছে",
      count: counts?.nearExpiryCount ?? 0,
      go: () => onNavigate("stock", "near_expiry"),
    },
    {
      label: "স্টক কম — কিনতে হবে",
      count: counts?.lowStockCount ?? 0,
      go: () => onNavigate("stock", "low"),
    },
    {
      label: "সরবরাহকারীর বাকি",
      count: counts?.supplierDueCount ?? 0,
      go: () => onNavigate("suppliers"),
    },
    {
      label: "কেনা এন্ট্রি বাকি",
      count: counts?.pendingPurchaseCount ?? 0,
      go: () => onNavigate("purchase"),
    },
  ].filter((i) => i.count > 0);
  return (
    <div className="space-y-5">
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
          <div className="col-span-2 sm:col-span-1">
            <BigActionTile
              title="আজকের হিসাব"
              subtitle="ক্যাশ ড্রয়ার, খরচ ও দিন শেষ"
              tone="emerald"
              icon={<Calculator className="h-7 w-7" aria-hidden="true" />}
              onClick={() => onNavigate("cash")}
            />
          </div>
        </div>
      </section>

      <BackupNudge />

      {showWizard ? (
        <OnboardingWizard onDone={() => setWizardDismissed(true)} />
      ) : null}
      {showOpeningPrompt ? (
        <OpeningCashPrompt
          businessDate={facts!.businessDate}
          onDone={() => setOpeningDismissed(true)}
        />
      ) : null}

      {drawerNegative ? (
        <button
          type="button"
          onClick={() => onNavigate("cash")}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border-2 border-dangerink bg-dangerbg px-4 py-3 text-left"
        >
          <span className="text-lg font-bold text-dangerink">
            ড্রয়ার ঋণাত্মক দেখাচ্ছে — শুরুর ক্যাশ বা কোনো এন্ট্রি বাদ পড়েছে
          </span>
          <span className="shrink-0 text-lg font-bold text-dangerink tabular-nums">
            {formatTaka(today?.expectedCashPaisa ?? 0)}
          </span>
        </button>
      ) : null}

      {facts && openingState !== "done" && !showWizard ? (
        <button
          type="button"
          onClick={() => onNavigate("cash")}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-warnbg px-4 py-3 text-left"
        >
          <span className="text-lg font-bold text-warnink">
            আজকের শুরুর ক্যাশ দেওয়া হয়নি — ট্যাপ করে দিন
          </span>
        </button>
      ) : null}

      {facts && !startStepsComplete(startSteps) ? (
        <section
          aria-label="শুরু করুন"
          className="rounded-2xl border border-line bg-card p-4"
        >
          <h2 className="mb-2 text-lg font-bold text-ink">
            শুরু করুন{" "}
            <span className="text-base font-semibold text-ink2 tabular-nums">
              ({startSteps.filter((s) => s.done).length}/{startSteps.length})
            </span>
          </h2>
          <div className="space-y-2">
            {startSteps.map((step) => (
              <button
                key={step.id}
                type="button"
                disabled={step.done}
                onClick={() => onNavigate(step.screen)}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-lg font-semibold ${
                  step.done
                    ? "bg-accentsoft text-accentdark"
                    : "border border-line bg-raised text-ink"
                }`}
              >
                <span aria-hidden="true">{step.done ? "✓" : "○"}</span>
                <span className={step.done ? "line-through" : ""}>
                  {step.label}
                </span>
              </button>
            ))}
          </div>
          {facts.hasDemoData ? (
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="mt-2 text-base font-bold text-warnink underline"
            >
              ডেমো ডাটা আছে — আসল হিসাবের আগে সেটিংস থেকে মুছে নিন
            </button>
          ) : null}
        </section>
      ) : firstRun && setup.done < setup.total ? (
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-warnbg px-4 py-3 text-left"
        >
          <span className="text-lg font-bold text-warnink">
            প্রথম সেটআপ বাকি আছে — দোকানের নাম, ডেমো মুছা, প্রথম স্টক
          </span>
          <span className="shrink-0 text-lg font-bold text-warnink tabular-nums">
            {setup.done}/{setup.total}
          </span>
        </button>
      ) : null}

      {/* Only what needs attention: zeros are hidden, nothing = reassurance. */}
      <section aria-label="সতর্কতা">
        {!counts ? (
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-lg font-bold text-ink2">লোড হচ্ছে…</p>
          </div>
        ) : attention.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-accentsoft p-4">
            <CheckCircle2 className="h-7 w-7 shrink-0 text-accentdark" aria-hidden="true" />
            <p className="text-lg font-bold text-accentdark">
              {counts && counts.productCount === 0
                ? "শুরু করতে স্টকে ওষুধ যোগ করুন"
                : "সব ঠিক আছে — এখন কোনো জরুরি কাজ নেই"}
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-line bg-card p-4">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-6 w-6 text-warnink" aria-hidden="true" />
              <h2 className="text-lg font-bold text-ink">জরুরি কাজ</h2>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {attention.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.go}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-warnbg px-4 py-3 text-left"
                >
                  <span className="text-lg font-semibold text-ink">{item.label}</span>
                  <span className="shrink-0 text-xl font-bold sm:text-2xl text-warnink tabular-nums">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Today summary cards per Section 13 */}
      <section aria-label="আজকের সারসংক্ষেপ">
        <h2 className="mb-3 text-lg font-bold text-ink">
          আজকের সংক্ষিপ্ত হিসাব
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate("reports", "sales")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">আজকের নগদ বিক্রি</p>
            <p className="mt-1 break-words text-xl font-bold sm:text-2xl text-ink tabular-nums sm:text-3xl">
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
            <p
              className={`mt-1 break-words text-xl font-bold sm:text-2xl tabular-nums sm:text-3xl ${drawerNegative ? "text-dangerink" : "text-accentdark"}`}
            >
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
            <p className="mt-1 break-words text-xl font-bold sm:text-2xl text-warnink tabular-nums sm:text-3xl">
              <SensitiveValue>{formatTaka(counts?.supplierDueTotalPaisa ?? 0)}</SensitiveValue>
            </p>
            <p className="text-base font-semibold text-accentdark">
              {counts?.supplierDueCount ?? 0} জনের বাকি
              {(counts?.supplierAdvanceTotalPaisa ?? 0) > 0
                ? ` • অগ্রিম ${formatTaka(counts?.supplierAdvanceTotalPaisa ?? 0)}`
                : ""}{" "}
              — বিস্তারিত দেখুন
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("reports", "sales")}
            className="rounded-xl border border-line bg-card p-4 text-left"
          >
            <p className="text-base font-medium text-ink3">আজকের আনুমানিক লাভ</p>
            <p className="mt-1 break-words text-xl font-bold sm:text-2xl text-accentdark tabular-nums sm:text-3xl">
              <SensitiveValue>{formatTaka(today?.profitPaisa ?? 0)}</SensitiveValue>
            </p>
            <p className="text-base font-semibold text-accentdark">
              কোন বিক্রিতে কত — বিস্তারিত দেখুন
            </p>
          </button>
        </div>
      </section>

      {/* Secondary quick links */}
      <section aria-label="অন্যান্য অপশন">
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onNavigate("suppliers")}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card px-2 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised sm:flex-row sm:gap-2 sm:px-3"
          >
            <Users className="h-6 w-6 text-accentdark" aria-hidden="true" />
            <span>সরবরাহকারী</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("reports")}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card px-2 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised sm:flex-row sm:gap-2 sm:px-3"
          >
            <BarChart3 className="h-6 w-6 text-accentdark" aria-hidden="true" />
            <span>রিপোর্ট</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card px-2 py-3 text-base font-semibold text-ink transition-colors hover:bg-raised sm:flex-row sm:gap-2 sm:px-3"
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
          ওষুধ {counts?.productCount ?? 0}টি • স্টক মূল্য{" "}
          {formatTaka(counts?.stockValueCostPaisa ?? 0)}। স্টক দেখতে ট্যাপ করুন।
        </span>
      </button>
    </div>
  );
}
