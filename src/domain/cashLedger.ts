import { assertIntegerPaisa } from './money';
import type { CashLedgerEvent } from './types';

export const BDT_NOTE_DENOMINATIONS = [
  1000, 500, 200, 100, 50, 20, 10, 5, 2, 1,
] as const;

export type NoteDenomination = (typeof BDT_NOTE_DENOMINATIONS)[number];
export type NoteCounts = Partial<Record<NoteDenomination, number>>;

export type CashDifferenceReason =
  | 'ভুল এন্ট্রি'
  | 'খরচ লেখা হয়নি'
  | 'টাকা কম/বেশি'
  | 'পরে ঠিক করব';

export interface CashSummary {
  openingCashPaisa: number;
  cashSalesPaisa: number;
  customerBakiPaymentsPaisa: number;
  supplierCashReturnsPaisa: number;
  ownerGaveCashPaisa: number;
  supplierPaymentsPaisa: number;
  shopExpensesPaisa: number;
  ownerTookCashPaisa: number;
  customerRefundsPaisa: number;
  adjustmentsPaisa: number;
  expectedCashPaisa: number;
}

/**
 * Computes expected drawer cash from append-only ledger events per Section 11.2:
 * Expected = opening + cash_sale + customer_baki_payment + supplier_cash_return
 *          + owner_gave_cash - supplier_payment - shop_expense
 *          - owner_took_cash - customer_refund (+ adjustments)
 */
export function summarizeCashLedger(
  events: readonly Pick<CashLedgerEvent, 'type' | 'amountPaisa'>[],
): CashSummary {
  const summary: CashSummary = {
    openingCashPaisa: 0,
    cashSalesPaisa: 0,
    customerBakiPaymentsPaisa: 0,
    supplierCashReturnsPaisa: 0,
    ownerGaveCashPaisa: 0,
    supplierPaymentsPaisa: 0,
    shopExpensesPaisa: 0,
    ownerTookCashPaisa: 0,
    customerRefundsPaisa: 0,
    adjustmentsPaisa: 0,
    expectedCashPaisa: 0,
  };

  for (const ev of events) {
    const amt = Math.abs(assertIntegerPaisa(ev.amountPaisa, `event.${ev.type}`));
    switch (ev.type) {
      case 'opening_cash':
        summary.openingCashPaisa += amt;
        break;
      case 'cash_sale':
        summary.cashSalesPaisa += amt;
        break;
      case 'customer_baki_payment':
        summary.customerBakiPaymentsPaisa += amt;
        break;
      case 'supplier_cash_return':
        summary.supplierCashReturnsPaisa += amt;
        break;
      case 'owner_gave_cash':
        summary.ownerGaveCashPaisa += amt;
        break;
      case 'supplier_payment':
        summary.supplierPaymentsPaisa += amt;
        break;
      case 'shop_expense':
        summary.shopExpensesPaisa += amt;
        break;
      case 'owner_took_cash':
        summary.ownerTookCashPaisa += amt;
        break;
      case 'customer_refund':
        summary.customerRefundsPaisa += amt;
        break;
      case 'cash_difference_adjustment':
        summary.adjustmentsPaisa += ev.amountPaisa;
        break;
    }
  }

  summary.expectedCashPaisa =
    summary.openingCashPaisa +
    summary.cashSalesPaisa +
    summary.customerBakiPaymentsPaisa +
    summary.supplierCashReturnsPaisa +
    summary.ownerGaveCashPaisa -
    summary.supplierPaymentsPaisa -
    summary.shopExpensesPaisa -
    summary.ownerTookCashPaisa -
    summary.customerRefundsPaisa +
    summary.adjustmentsPaisa;

  return summary;
}

/**
 * Counts cash notes/coins in integer paisa.
 */
export function countNotesToPaisa(counts: NoteCounts): number {
  let totalTaka = 0;
  for (const denom of BDT_NOTE_DENOMINATIONS) {
    const qty = counts[denom] ?? 0;
    if (!Number.isInteger(qty) || qty < 0) {
      throw new Error(`Invalid note count for ${denom}: ${qty}`);
    }
    totalTaka += denom * qty;
  }
  return totalTaka * 100;
}

export interface DayCloseDifferenceEvaluation {
  differencePaisa: number;
  requiresReason: boolean;
  valid: boolean;
  errorBangla?: string;
}

export function evaluateDayCloseDifference(
  expectedPaisa: number,
  countedPaisa: number,
  reason?: CashDifferenceReason | null,
): DayCloseDifferenceEvaluation {
  assertIntegerPaisa(expectedPaisa, 'expectedPaisa');
  assertIntegerPaisa(countedPaisa, 'countedPaisa');
  const differencePaisa = countedPaisa - expectedPaisa;
  const requiresReason = differencePaisa !== 0;

  if (requiresReason && !reason) {
    return {
      differencePaisa,
      requiresReason: true,
      valid: false,
      errorBangla: 'টাকার পার্থক্যের কারণ নির্বাচন করুন',
    };
  }

  return {
    differencePaisa,
    requiresReason,
    valid: true,
  };
}

export const CASH_DIFFERENCE_REASONS: readonly CashDifferenceReason[] = [
  'ভুল এন্ট্রি',
  'খরচ লেখা হয়নি',
  'টাকা কম/বেশি',
  'পরে ঠিক করব',
] as const;

export const QUICK_EXPENSE_LABELS = [
  'চা/নাস্তা',
  'যাতায়াত',
  'মোবাইল রিচার্জ',
  'দোকান খরচ',
  'অন্যান্য',
] as const;

export type ManualCashEntryKind =
  | 'opening_cash'
  | 'shop_expense'
  | 'owner_gave_cash'
  | 'owner_took_cash';

export interface ManualCashEntryPlan {
  type: ManualCashEntryKind;
  /** Signed paisa as stored in the ledger: in positive, out negative. */
  amountPaisa: number;
  note: string | null;
}

const MANUAL_ENTRY_SIGN: Record<ManualCashEntryKind, 1 | -1> = {
  opening_cash: 1,
  shop_expense: -1,
  owner_gave_cash: 1,
  owner_took_cash: -1,
};

/**
 * Plans a manual drawer entry (Section 11.4/11.5). Expense needs amount
 * only, note optional. Owner in/out is neither sale nor expense; it only
 * explains drawer cash. Amount must be positive integer paisa.
 */
export function planManualCashEntry(
  kind: ManualCashEntryKind,
  amountPaisa: number,
  note?: string | null,
): ManualCashEntryPlan {
  assertIntegerPaisa(amountPaisa, 'amountPaisa');
  if (amountPaisa <= 0) {
    throw new Error('টাকার পরিমাণ সঠিক নয়');
  }
  return {
    type: kind,
    amountPaisa: MANUAL_ENTRY_SIGN[kind] * amountPaisa,
    note: note?.trim() ? note.trim() : null,
  };
}

export function cashLedgerTypeLabelBangla(type: CashLedgerEvent['type']): string {
  switch (type) {
    case 'opening_cash': return 'শুরুর ক্যাশ';
    case 'cash_sale': return 'নগদ বিক্রি';
    case 'customer_baki_payment': return 'বাকি আদায়';
    case 'supplier_payment': return 'সরবরাহকারী প্রদান';
    case 'shop_expense': return 'দোকান খরচ';
    case 'owner_took_cash': return 'মালিক টাকা নিল';
    case 'owner_gave_cash': return 'মালিক টাকা দিল';
    case 'customer_refund': return 'ক্রেতা ফেরত';
    case 'supplier_cash_return': return 'সরবরাহকারী ফেরত';
    case 'cash_difference_adjustment': return 'পার্থক্য সমন্বয়';
  }
}

/** Next calendar business date (YYYY-MM-DD) after the given one. */
export function nextBusinessDate(businessDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(businessDate);
  if (!match) throw new Error(`Invalid business date: "${businessDate}"`);
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + 1,
  );
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface DayClosePlan {
  expectedPaisa: number;
  countedPaisa: number;
  differencePaisa: number;
  reason: CashDifferenceReason | null;
  /** Closing (counted) cash becomes next day opening cash (Section 11.3). */
  nextOpeningPaisa: number;
  /** Signed adjustment event amount; 0 when counted matches expected. */
  adjustmentPaisa: number;
}

/**
 * Day-close plan (Section 11.3): difference = counted - expected; a non-zero
 * difference needs a reason; closing cash becomes next day opening.
 */
export function planDayClose(
  summary: Pick<CashSummary, 'expectedCashPaisa'>,
  countedPaisa: number,
  reason?: CashDifferenceReason | null,
): DayClosePlan {
  const evaluation = evaluateDayCloseDifference(
    summary.expectedCashPaisa,
    countedPaisa,
    reason,
  );
  if (!evaluation.valid) {
    throw new Error(evaluation.errorBangla ?? 'দিন শেষ করা যায়নি');
  }
  if (countedPaisa < 0) {
    throw new Error('গোনা টাকা সঠিক নয়');
  }
  return {
    expectedPaisa: summary.expectedCashPaisa,
    countedPaisa,
    differencePaisa: evaluation.differencePaisa,
    reason: evaluation.requiresReason ? reason ?? null : null,
    nextOpeningPaisa: countedPaisa,
    adjustmentPaisa: evaluation.differencePaisa,
  };
}
