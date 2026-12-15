import { assertIntegerPaisa } from './money';
import type { PurchaseUnit } from './types';
import { convertPurchaseUnitToBaseUnits, type PackSpec } from './units';

export interface PurchaseLineCostInput {
  pack: PackSpec;
  paidQuantity: number;
  paidUnit: PurchaseUnit;
  freeQuantity?: number;
  freeUnit?: PurchaseUnit;
  lineTotalCostPaisa: number;
}

export interface PurchaseLineCostResult {
  paidBaseUnits: number;
  freeBaseUnits: number;
  totalBaseUnits: number;
  /** Integer paisa per base unit (rounded to nearest paisa). */
  costPerBaseUnitPaisa: number;
  /** Effective cost per strip in paisa (for strip items), rounded to nearest paisa. */
  effectiveCostPerStripPaisa: number | null;
  isFreeSample: boolean;
  totalCostPaisa: number;
}

/**
 * Calculates total stock added (paid + free) and effective cost per unit in paisa.
 * Acceptance test 23: Buy 10 strip + 1 free strip for 1000 taka -> 11 strip,
 * effective cost = 1000 / 11 = 90.91 taka/strip (9091 paisa/strip).
 */
export function calculatePurchaseLineCost(
  input: PurchaseLineCostInput,
): PurchaseLineCostResult {
  assertIntegerPaisa(input.lineTotalCostPaisa, 'lineTotalCostPaisa');
  if (input.lineTotalCostPaisa < 0) {
    throw new Error('Purchase line cost cannot be negative');
  }

  const paidBaseUnits = convertPurchaseUnitToBaseUnits(
    input.paidQuantity,
    input.paidUnit,
    input.pack,
  );
  const freeBaseUnits = convertPurchaseUnitToBaseUnits(
    input.freeQuantity ?? 0,
    input.freeUnit ?? input.paidUnit,
    input.pack,
  );
  const totalBaseUnits = paidBaseUnits + freeBaseUnits;

  if (totalBaseUnits <= 0) {
    throw new Error('Total purchase quantity must be greater than 0');
  }

  const isFreeSample = input.lineTotalCostPaisa === 0;
  const costPerBaseUnitPaisa = Math.round(
    input.lineTotalCostPaisa / totalBaseUnits,
  );
  const effectiveCostPerStripPaisa =
    input.pack.piecesPerStrip > 1
      ? Math.round(
          (input.lineTotalCostPaisa * input.pack.piecesPerStrip) /
            totalBaseUnits,
        )
      : null;

  return {
    paidBaseUnits,
    freeBaseUnits,
    totalBaseUnits,
    costPerBaseUnitPaisa,
    effectiveCostPerStripPaisa,
    isFreeSample,
    totalCostPaisa: input.lineTotalCostPaisa,
  };
}

export type PurchasePaymentValidation =
  | {
      ok: true;
      totalBillPaisa: number;
      cashPaidNowPaisa: number;
      /** Positive = due owed to supplier. Negative = advance paid to supplier. */
      duePaisa: number;
    }
  | {
      ok: false;
      errorCode: 'SUPPLIER_REQUIRED_FOR_DUE' | 'INVALID_AMOUNT';
      errorBangla: string;
    };

export function evaluatePurchasePayment(
  totalBillPaisa: number,
  cashPaidNowPaisa: number,
  supplierId: string | null,
): PurchasePaymentValidation {
  assertIntegerPaisa(totalBillPaisa, 'totalBillPaisa');
  assertIntegerPaisa(cashPaidNowPaisa, 'cashPaidNowPaisa');

  if (totalBillPaisa < 0 || cashPaidNowPaisa < 0) {
    return {
      ok: false,
      errorCode: 'INVALID_AMOUNT',
      errorBangla: 'টাকার পরিমাণ সঠিক নয়',
    };
  }

  const duePaisa = totalBillPaisa - cashPaidNowPaisa;
  if (duePaisa > 0 && !supplierId) {
    return {
      ok: false,
      errorCode: 'SUPPLIER_REQUIRED_FOR_DUE',
      errorBangla: 'বাকি থাকলে সরবরাহকারী নির্বাচন করুন',
    };
  }

  return {
    ok: true,
    totalBillPaisa,
    cashPaidNowPaisa,
    duePaisa,
  };
}

export interface SupplierLedgerEntry {
  type: 'purchase' | 'payment' | 'purchase_return' | 'adjustment';
  /**
   * purchase: +totalBillPaisa
   * payment: +paidPaisa (subtracted from balance)
   * purchase_return: +returnDueReductionPaisa (subtracted from balance)
   * adjustment: signed paisa added to balance
   */
  amountPaisa: number;
}

/**
 * Computes supplier balance:
 * total purchase bill - total cash paid - purchase returns + adjustments.
 */
export function calculateSupplierBalancePaisa(
  entries: readonly SupplierLedgerEntry[],
): number {
  let balance = 0;
  for (const entry of entries) {
    assertIntegerPaisa(entry.amountPaisa, `supplier.${entry.type}`);
    switch (entry.type) {
      case 'purchase':
        balance += entry.amountPaisa;
        break;
      case 'payment':
        balance -= entry.amountPaisa;
        break;
      case 'purchase_return':
        balance -= entry.amountPaisa;
        break;
      case 'adjustment':
        balance += entry.amountPaisa;
        break;
    }
  }
  return balance;
}
