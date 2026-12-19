import { getCashDayView } from "../db/cashService";
import { formatTaka } from "../domain/money";
import { cashOutWarnings } from "../domain/onboarding";
import { confirmDialog } from "./dialogs";

/**
 * One pre-save gate for every entry that moves cash: day already closed,
 * cash-out beyond the drawer (negative drawer), and paying beyond the
 * bill/due (supplier advance). Returns true when the owner confirms or
 * when there is nothing to warn about.
 */
export async function confirmCashGate(input: {
  /** Cash leaving the drawer in this entry (0 for cash-in entries). */
  cashOutPaisa?: number;
  /** Bill/due this payment is against; advance is judged on paidTotal. */
  billPaisa?: number | null;
  /** Total paid against the bill including earlier payments. */
  paidTotalPaisa?: number | null;
}): Promise<boolean> {
  const view = await getCashDayView();
  const drawer = view.summary.expectedCashPaisa;
  const cashOut = input.cashOutPaisa ?? 0;
  const warnings = cashOutWarnings({
    drawerPaisa: drawer,
    cashOutPaisa: cashOut,
    billPaisa: null,
  });
  const parts: string[] = [];
  if (view.dayClose) {
    parts.push(
      "আজকের হিসাব আগেই বন্ধ করা হয়েছে। এই এন্ট্রি বন্ধ রিপোর্টের পরে যাবে, আর আগামীকালের শুরুর ক্যাশে নিজে থেকে যোগ হবে না।",
    );
  }
  if (warnings.includes("exceeds_drawer")) {
    parts.push(
      drawer < 0
        ? `ড্রয়ার আগেই ঋণাত্মক (${formatTaka(drawer)}), তার উপর আরো ${formatTaka(cashOut)} বের হচ্ছে। শুরুর ক্যাশ বা কোনো এন্ট্রি বাদ পড়েছে কিনা দেখুন।`
        : `ড্রয়ারে আছে ${formatTaka(drawer)}, কিন্তু বের হচ্ছে ${formatTaka(cashOut)} — ড্রয়ার ঋণাত্মক হয়ে যাবে। শুরুর ক্যাশ দেওয়া হয়েছে তো?`,
    );
  }
  const bill = input.billPaisa ?? null;
  const paidTotal = input.paidTotalPaisa ?? null;
  if (bill != null && paidTotal != null && paidTotal > Math.max(0, bill)) {
    parts.push(
      bill > 0
        ? `বিল/বাকি ${formatTaka(bill)}, মোট দিচ্ছেন ${formatTaka(paidTotal)} — বাড়তি ${formatTaka(paidTotal - bill)} সরবরাহকারীর কাছে অগ্রিম যাবে।`
        : `বাকি নাই — পুরো ${formatTaka(paidTotal)} অগ্রিম যাবে।`,
    );
  }
  if (parts.length === 0) return true;
  return confirmDialog({
    title: "নিশ্চিত করুন",
    message: parts.join("\n"),
    confirmLabel: "হ্যাঁ, সেভ করুন",
    cancelLabel: "না, ফিরে যাই",
    tone: "danger",
  });
}
