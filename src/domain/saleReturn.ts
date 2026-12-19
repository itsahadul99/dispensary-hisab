import { isBatchExpired } from "./expiry";
import type { Batch } from "./types";

/**
 * Customer return (spec 9.12). Pure planning; the DB wrapper is in
 * db/returnService.ts.
 *
 * - Sealed good return goes back to the SAME batch (sealed count grows).
 * - Loose/cut-strip good return grows that batch's loose quantity.
 * - Damaged / expired / unknown-batch returns NEVER go to sellable stock;
 *   they are recorded (reason, refund, loss) so the hisab stays honest.
 * - Cash refund is always a visible negative drawer event. An exchange is
 *   a refund plus a normal new sale, so the difference is never hidden.
 */

export type ReturnForm = "sealed" | "loose";
export type ReturnCondition = "good" | "damaged" | "expired";

export interface ReturnableSaleItem {
  quantityBaseUnits: number;
  lineTotalPaisa: number;
  costTotalPaisa: number | null;
  batchId: string | null;
}

export interface ReturnSaleContext {
  subtotalPaisa: number;
  discountPaisa: number;
}

export interface CustomerReturnPlan {
  quantityBaseUnits: number;
  refundPaisa: number;
  /** Cost of the returned goods (known part only). */
  costPaisa: number;
  restock: boolean;
  /** Why it did not go back to shelf stock, if it did not. */
  notRestockedReasonBangla: string | null;
  updatedBatch: Batch | null;
}

export type CustomerReturnResult =
  | { ok: true; plan: CustomerReturnPlan }
  | { ok: false; reason: string; messageBangla: string };

/** Default refund: this share of the line, net of the sale's discount. */
export function defaultRefundPaisa(
  item: ReturnableSaleItem,
  sale: ReturnSaleContext,
  quantityBaseUnits: number,
): number {
  if (item.quantityBaseUnits <= 0 || quantityBaseUnits <= 0) return 0;
  const net =
    sale.subtotalPaisa > 0
      ? (item.lineTotalPaisa * (sale.subtotalPaisa - sale.discountPaisa)) /
        sale.subtotalPaisa
      : item.lineTotalPaisa;
  return Math.max(0, Math.round((net * quantityBaseUnits) / item.quantityBaseUnits));
}

export function planCustomerReturn(input: {
  item: ReturnableSaleItem;
  sale: ReturnSaleContext;
  alreadyReturnedBaseUnits: number;
  quantityBaseUnits: number;
  form: ReturnForm;
  condition: ReturnCondition;
  /** Owner-chosen refund; defaults to the proportional net price. */
  refundPaisa?: number | null;
  batch: Batch | null;
  asOfDate?: Date;
}): CustomerReturnResult {
  const { item, quantityBaseUnits: qty } = input;
  if (!Number.isInteger(qty) || qty <= 0) {
    return { ok: false, reason: "INVALID_QUANTITY", messageBangla: "ফেরতের পরিমাণ সঠিক নয়" };
  }
  const left = item.quantityBaseUnits - input.alreadyReturnedBaseUnits;
  if (qty > left) {
    return {
      ok: false,
      reason: "EXCEEDS_SOLD",
      messageBangla:
        left <= 0
          ? "এই আইটেম আগেই পুরোটা ফেরত নেওয়া হয়েছে"
          : `বেচা পরিমাণের বেশি ফেরত হবে না (সর্বোচ্চ ${left})`,
    };
  }
  const refund =
    input.refundPaisa ?? defaultRefundPaisa(item, input.sale, qty);
  if (!Number.isInteger(refund) || refund < 0) {
    return { ok: false, reason: "INVALID_REFUND", messageBangla: "ফেরতের টাকা সঠিক নয়" };
  }
  const maxRefund = Math.round(
    (item.lineTotalPaisa * qty) / item.quantityBaseUnits,
  );
  if (refund > maxRefund) {
    return {
      ok: false,
      reason: "REFUND_TOO_HIGH",
      messageBangla: "যে দামে বিক্রি হয়েছিল তার বেশি ফেরত দেওয়া যাবে না",
    };
  }
  const cost =
    item.costTotalPaisa != null
      ? Math.round((item.costTotalPaisa * qty) / item.quantityBaseUnits)
      : 0;

  const now = input.asOfDate ?? new Date();
  let reason: string | null = null;
  if (input.condition === "damaged") reason = "নষ্ট/ভাঙা — আবার বিক্রি হবে না";
  else if (input.condition === "expired") reason = "মেয়াদ শেষ — আবার বিক্রি হবে না";
  else if (!input.batch) reason = "ব্যাচ জানা নাই — আলাদা করে রাখুন";
  else if (isBatchExpired(input.batch.expiryYearMonth, now))
    reason = "ব্যাচের মেয়াদ শেষ — আবার বিক্রি হবে না";

  if (reason || !input.batch) {
    return {
      ok: true,
      plan: {
        quantityBaseUnits: qty,
        refundPaisa: refund,
        costPaisa: cost,
        restock: false,
        notRestockedReasonBangla: reason,
        updatedBatch: null,
      },
    };
  }

  const batch = { ...input.batch };
  batch.quantityBaseUnits += qty;
  if (input.form === "loose") {
    batch.looseQuantityBaseUnits = Math.min(
      batch.quantityBaseUnits,
      batch.looseQuantityBaseUnits + qty,
    );
  }
  if (batch.totalCostRemainingPaisa != null && item.costTotalPaisa != null) {
    batch.totalCostRemainingPaisa += cost;
  }
  if (batch.status === "finished") batch.status = "active";
  return {
    ok: true,
    plan: {
      quantityBaseUnits: qty,
      refundPaisa: refund,
      costPaisa: cost,
      restock: true,
      notRestockedReasonBangla: null,
      updatedBatch: batch,
    },
  };
}

/** Profit effect of a return: refund given back minus cost recovered. */
export function returnProfitImpactPaisa(r: {
  refundPaisa: number;
  costPaisa: number;
  restocked: boolean;
}): number {
  return -(r.refundPaisa - (r.restocked ? r.costPaisa : 0));
}
