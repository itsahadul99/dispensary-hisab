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
