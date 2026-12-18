import type { Batch } from "./types";

export type SupplierReturnReason = "expiry" | "damage" | "wrong_item" | "other";
export type SupplierReturnSettlement = "due_reduction" | "cash_refund";

export interface SupplierReturnPlan {
  quantityBaseUnits: number;
  looseReturned: number;
  sealedReturned: number;
  valuePaisa: number;
  remainingQuantityBaseUnits: number;
  remainingLooseBaseUnits: number;
  remainingCostPaisa: number | null;
  dueReductionPaisa: number;
  cashRefundPaisa: number;
}

export type SupplierReturnResult =
  | { ok: true; plan: SupplierReturnPlan }
  | { ok: false; reason: string; messageBangla: string };

/**
 * Plan returning stock from one batch to its supplier.
 * Loose pieces go back first (they cannot be re-sealed), then sealed stock.
 * Value uses the batch's exact remaining cost so paisa never drift:
 * returning everything returns exactly totalCostRemainingPaisa.
 */
export function planSupplierReturn(
  batch: Batch,
  quantityBaseUnits: number,
  settlement: SupplierReturnSettlement,
  valueOverridePaisa?: number | null,
): SupplierReturnResult {
  if (!Number.isInteger(quantityBaseUnits) || quantityBaseUnits <= 0) {
    return { ok: false, reason: "INVALID_QUANTITY", messageBangla: "ফেরতের পরিমাণ সঠিক নয়" };
  }
  if (batch.quantityBaseUnits <= 0) {
    return { ok: false, reason: "NO_STOCK", messageBangla: "এই ব্যাচে স্টক নাই" };
  }
  if (quantityBaseUnits > batch.quantityBaseUnits) {
    return { ok: false, reason: "EXCEEDS_STOCK", messageBangla: "স্টকের বেশি ফেরত দেওয়া যাবে না" };
  }
  if (
    valueOverridePaisa != null &&
    (!Number.isInteger(valueOverridePaisa) || valueOverridePaisa < 0)
  ) {
    return { ok: false, reason: "INVALID_VALUE", messageBangla: "ফেরতের টাকার পরিমাণ সঠিক নয়" };
  }
  const loose = Math.min(batch.looseQuantityBaseUnits, batch.quantityBaseUnits);
  const looseReturned = Math.min(loose, quantityBaseUnits);
  const sealedReturned = quantityBaseUnits - looseReturned;
  const totalCost = batch.totalCostRemainingPaisa ?? null;
  const costValue =
    totalCost != null
      ? quantityBaseUnits === batch.quantityBaseUnits
        ? totalCost
        : Math.round((totalCost * quantityBaseUnits) / batch.quantityBaseUnits)
      : batch.costPerBaseUnitPaisa != null
        ? batch.costPerBaseUnitPaisa * quantityBaseUnits
        : 0;
  const valuePaisa = valueOverridePaisa ?? costValue;
  return {
    ok: true,
    plan: {
      quantityBaseUnits,
      looseReturned,
      sealedReturned,
      valuePaisa,
      remainingQuantityBaseUnits: batch.quantityBaseUnits - quantityBaseUnits,
      remainingLooseBaseUnits: loose - looseReturned,
      remainingCostPaisa: totalCost != null ? Math.max(0, totalCost - costValue) : null,
      dueReductionPaisa: settlement === "due_reduction" ? valuePaisa : 0,
      cashRefundPaisa: settlement === "cash_refund" ? valuePaisa : 0,
    },
  };
}

export const RETURN_REASON_LABELS: Record<SupplierReturnReason, string> = {
  expiry: "মেয়াদ শেষ / কাছাকাছি",
  damage: "নষ্ট / ভাঙা",
  wrong_item: "ভুল ওষুধ এসেছে",
  other: "অন্য কারণ",
};
