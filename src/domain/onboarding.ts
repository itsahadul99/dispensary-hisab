/**
 * First-launch onboarding + daily opening-cash derivations (pure, testable).
 * Owner-facing only: no installer/pilot language reaches the shop owner.
 */

export interface OnboardingFacts {
  shopName: string;
  ownerName: string;
  onboardingDone: boolean;
  hasRealMedicine: boolean;
  hasRealStock: boolean;
  hasPurchase: boolean;
  hasSale: boolean;
  hasDayClose: boolean;
  hasOpeningCashToday: boolean;
  openingCashSkippedDate: string | null;
  businessDate: string;
}

/** Wizard shows only on a genuinely fresh install: no shop name yet and
 *  the owner has not finished/skipped it before. Existing shops that
 *  already set a name never see it. */
export function needsOnboardingWizard(
  facts: Pick<OnboardingFacts, "shopName" | "onboardingDone">,
): boolean {
  return !facts.onboardingDone && !facts.shopName.trim();
}

export interface StartStep {
  id: "medicine" | "stock" | "purchase" | "sale" | "day-close";
  label: string;
  done: boolean;
  screen: "stock" | "purchase" | "sale" | "cash";
}

/** "শুরু করুন" checklist on Home: tappable deep links, auto-ticked from
 *  real data, gone once every step is done. */
export function deriveStartSteps(
  facts: Pick<
    OnboardingFacts,
    "hasRealMedicine" | "hasRealStock" | "hasPurchase" | "hasSale" | "hasDayClose"
  >,
): StartStep[] {
  return [
    { id: "medicine", label: "প্রথম ওষুধ যোগ করুন", done: facts.hasRealMedicine, screen: "stock" },
    { id: "stock", label: "শুরুর স্টক তুলুন", done: facts.hasRealStock, screen: "stock" },
    { id: "purchase", label: "প্রথম কেনা এন্ট্রি করুন", done: facts.hasPurchase, screen: "purchase" },
    { id: "sale", label: "প্রথম বিক্রি করুন", done: facts.hasSale, screen: "sale" },
    { id: "day-close", label: "দিন শেষে হিসাব মেলান", done: facts.hasDayClose, screen: "cash" },
  ];
}

export function startStepsComplete(steps: readonly StartStep[]): boolean {
  return steps.every((s) => s.done);
}

/**
 * Daily opening cash: needed when today has no opening-cash entry.
 * `prompt` = show the modal once; after "পরে দেব" the same day only the
 * persistent banner remains. A new calendar day prompts again.
 */
export function openingCashState(
  facts: Pick<
    OnboardingFacts,
    "hasOpeningCashToday" | "openingCashSkippedDate" | "businessDate"
  >,
): "done" | "prompt" | "banner" {
  if (facts.hasOpeningCashToday) return "done";
  return facts.openingCashSkippedDate === facts.businessDate
    ? "banner"
    : "prompt";
}

export type CashOutWarning = "exceeds_drawer" | "exceeds_bill";

/**
 * Pre-save warnings for cash leaving the drawer (purchase payment,
 * supplier payment). A typo must not silently drive the drawer negative
 * or turn into a supplier advance.
 */
export function cashOutWarnings(input: {
  drawerPaisa: number;
  cashOutPaisa: number;
  /** Bill/due the payment is against; omit when not applicable. */
  billPaisa?: number | null;
}): CashOutWarning[] {
  const warnings: CashOutWarning[] = [];
  if (input.cashOutPaisa > 0 && input.cashOutPaisa > input.drawerPaisa)
    warnings.push("exceeds_drawer");
  if (
    input.billPaisa != null &&
    input.cashOutPaisa > Math.max(0, input.billPaisa)
  )
    warnings.push("exceeds_bill");
  return warnings;
}

/**
 * Day-close clarity: entries after a close must not silently diverge
 * from the saved close figure.
 */
export function postCloseSummary(input: {
  closedExpectedPaisa: number;
  currentExpectedPaisa: number;
}): { laterEntriesPaisa: number; diverged: boolean } {
  const later = input.currentExpectedPaisa - input.closedExpectedPaisa;
  return { laterEntriesPaisa: later, diverged: later !== 0 };
}
