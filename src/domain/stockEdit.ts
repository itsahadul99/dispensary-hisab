import { isBatchExpired, isValidExpiryYearMonth } from "./expiry";
import type { Batch, BatchStatus, Product } from "./types";

/**
 * Editing stock that is already on the shelf (owner correction flow).
 *
 * The owner must be able to fix a wrong price or a wrong count without the
 * ledger lying: quantity changes are planned as a signed delta that the
 * service records as a `count_adjustment` stock movement, never a silent
 * overwrite. Price edits only change product/batch MRP going forward; past
 * sales keep their snapshot prices.
 */

export interface ProductEditInput {
  brandName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  company: string;
  piecesPerStrip: number;
  stripsPerBox: number;
  /** Selling price for one strip; null for non-strip items. */
  mrpPerStripPaisa: number | null;
  /** Selling price for one piece / bottle / vial. */
  mrpPerBaseUnitPaisa: number;
  lowStockThresholdBaseUnits: number;
  aliases: string[];
  isAntibiotic: boolean;
  isPrescriptionOnly: boolean;
  isControlled?: boolean;
}

export interface BatchEditInput {
  batchId: string;
  /** Sealed strips on the shelf (strip items only). */
  sealedStrips: number;
  /** Loose pieces on the shelf (strip items only). */
  looseUnits: number;
  /** Total quantity for bottle/vial/etc (piecesPerStrip = 1). */
  baseQuantity: number;
  /** '' = expiry unknown (batch stays/goes quarantined, never sellable). */
  expiryYearMonth: string;
  batchNumber: string;
  /**
   * Exact remaining cost of this batch in paisa, as corrected by the owner.
   * Null = cost unknown. When quantity changes and the owner did not touch
   * the cost field, the service scales this proportionally instead.
   */
  totalCostRemainingPaisa: number | null;
  /** Owner explicitly typed a new cost (vs leaving the shown value). */
  costWasEdited: boolean;
  /** Why the count changed; required when quantity changes. */
  reason: string;
}

export interface StockEditPlan {
  product: Product;
  batch: Batch;
  /** Signed quantity delta to record as a count_adjustment movement. */
  quantityDelta: number;
  looseDelta: number;
  /** True when price changed (applies to future sales only). */
  priceChanged: boolean;
  /** True when the change is big enough to ask "sure?" first. */
  needsConfirm: boolean;
  confirmReasonsBangla: string[];
}

export type StockEditResult =
  | { ok: true; plan: StockEditPlan }
  | { ok: false; messageBangla: string };

function isNonNegativeInt(n: number): boolean {
  return Number.isInteger(n) && n >= 0;
}

export function planStockEdit(
  product: Product,
  batch: Batch,
  productInput: ProductEditInput,
  batchInput: BatchEditInput,
  asOfDate: Date = new Date(),
): StockEditResult {
  if (batch.productId !== product.id) {
    return { ok: false, messageBangla: "ব্যাচ এই ওষুধের নয়" };
  }
  if (!productInput.brandName.trim()) {
    return { ok: false, messageBangla: "ওষুধের নাম দিন" };
  }
  if (!isNonNegativeInt(productInput.piecesPerStrip) || productInput.piecesPerStrip < 1) {
    return { ok: false, messageBangla: "প্রতি স্ট্রিপে পিস ঠিক নয়" };
  }
  if (!isNonNegativeInt(productInput.stripsPerBox) || productInput.stripsPerBox < 1) {
    return { ok: false, messageBangla: "প্রতি বক্সে স্ট্রিপ ঠিক নয়" };
  }
  if (
    !isNonNegativeInt(productInput.mrpPerBaseUnitPaisa) ||
    (productInput.mrpPerStripPaisa !== null &&
      !isNonNegativeInt(productInput.mrpPerStripPaisa))
  ) {
    return { ok: false, messageBangla: "বিক্রির দাম ঠিক নয়" };
  }
  if (!isNonNegativeInt(productInput.lowStockThresholdBaseUnits)) {
    return { ok: false, messageBangla: "কম স্টকের সীমা ঠিক নয়" };
  }
  if (
    batchInput.expiryYearMonth &&
    !isValidExpiryYearMonth(batchInput.expiryYearMonth)
  ) {
    return { ok: false, messageBangla: "মেয়াদ YYYY-MM আকারে দিন" };
  }
  if (
    batchInput.totalCostRemainingPaisa !== null &&
    !isNonNegativeInt(batchInput.totalCostRemainingPaisa)
  ) {
    return { ok: false, messageBangla: "কেনা দাম ঠিক নয়" };
  }

  const piecesPerStrip = productInput.piecesPerStrip;
  const isStripItem = piecesPerStrip > 1;
  let newQuantity: number;
  let newLoose: number;
  if (isStripItem) {
    if (
      !isNonNegativeInt(batchInput.sealedStrips) ||
      !isNonNegativeInt(batchInput.looseUnits)
    ) {
      return { ok: false, messageBangla: "পরিমাণ ঠিক নয়" };
    }
    newQuantity =
      batchInput.sealedStrips * piecesPerStrip + batchInput.looseUnits;
    newLoose = batchInput.looseUnits;
  } else {
    if (!isNonNegativeInt(batchInput.baseQuantity)) {
      return { ok: false, messageBangla: "পরিমাণ ঠিক নয়" };
    }
    newQuantity = batchInput.baseQuantity;
    newLoose = 0;
  }

  const quantityDelta = newQuantity - batch.quantityBaseUnits;
  const looseDelta = newLoose - batch.looseQuantityBaseUnits;
  if (quantityDelta !== 0 && !batchInput.reason.trim()) {
    return {
      ok: false,
      messageBangla: "পরিমাণ বদলালে কারণ লিখুন (যেমন: গুনে কম পেলাম)",
    };
  }

  // Cost exactness: owner-typed cost wins. Otherwise scale the exact
  // remaining cost with the corrected quantity so per-piece cost (and
  // profit) does not drift; zero quantity means zero remaining cost.
  let totalCostRemainingPaisa: number | null;
  if (newQuantity === 0) {
    totalCostRemainingPaisa = 0;
  } else if (batchInput.costWasEdited) {
    totalCostRemainingPaisa = batchInput.totalCostRemainingPaisa;
  } else if (batch.totalCostRemainingPaisa != null && batch.quantityBaseUnits > 0) {
    totalCostRemainingPaisa = Math.round(
      (batch.totalCostRemainingPaisa * newQuantity) / batch.quantityBaseUnits,
    );
  } else {
    totalCostRemainingPaisa = batchInput.totalCostRemainingPaisa;
  }

  // Status follows expiry truth: unknown/expired expiry is never sellable,
  // a corrected future expiry returns a quarantined batch to the shelf.
  // Returned/finished batches keep their status unless stock reappears.
  let status: BatchStatus = batch.status;
  const expired =
    batchInput.expiryYearMonth !== "" &&
    isBatchExpired(batchInput.expiryYearMonth, asOfDate);
  if (newQuantity === 0) {
    status = batch.status === "returned" ? "returned" : "finished";
  } else if (!batchInput.expiryYearMonth || expired) {
    status = "quarantined";
  } else if (
    batch.status === "quarantined" ||
    batch.status === "expired" ||
    batch.status === "finished"
  ) {
    status = "active";
  }

  const nowIso = asOfDate.toISOString();
  const editedProduct: Product = {
    ...product,
    brandName: productInput.brandName.trim(),
    genericName: productInput.genericName.trim(),
    strength: productInput.strength.trim(),
    dosageForm: productInput.dosageForm.trim() || product.dosageForm,
    company: productInput.company.trim(),
    piecesPerStrip,
    stripsPerBox: productInput.stripsPerBox,
    defaultMrpPerStripPaisa: isStripItem
      ? productInput.mrpPerStripPaisa
      : null,
    defaultMrpPerBaseUnitPaisa: productInput.mrpPerBaseUnitPaisa,
    lowStockThresholdBaseUnits: productInput.lowStockThresholdBaseUnits,
    aliases: productInput.aliases
      .map((a) => a.trim())
      .filter((a) => a.length > 0),
    isAntibiotic: productInput.isAntibiotic,
    isControlled: productInput.isControlled ?? product.isControlled,
    isPrescriptionOnly: productInput.isPrescriptionOnly,
    updatedAt: nowIso,
  };

  const editedBatch: Batch = {
    ...batch,
    batchNumber: batchInput.batchNumber.trim() || null,
    expiryYearMonth: batchInput.expiryYearMonth,
    mrpPerStripPaisa: editedProduct.defaultMrpPerStripPaisa,
    mrpPerBaseUnitPaisa: editedProduct.defaultMrpPerBaseUnitPaisa,
    costPerBaseUnitPaisa:
      totalCostRemainingPaisa != null && newQuantity > 0
        ? Math.round(totalCostRemainingPaisa / newQuantity)
        : batch.costPerBaseUnitPaisa,
    totalCostRemainingPaisa,
    quantityBaseUnits: newQuantity,
    looseQuantityBaseUnits: Math.min(newLoose, newQuantity),
    status,
    updatedAt: nowIso,
  };

  const priceChanged =
    product.defaultMrpPerStripPaisa !==
      editedProduct.defaultMrpPerStripPaisa ||
    product.defaultMrpPerBaseUnitPaisa !==
      editedProduct.defaultMrpPerBaseUnitPaisa ||
    batch.mrpPerStripPaisa !== editedBatch.mrpPerStripPaisa ||
    batch.mrpPerBaseUnitPaisa !== editedBatch.mrpPerBaseUnitPaisa;

  const confirmReasonsBangla: string[] = [];
  if (
    batch.quantityBaseUnits > 0 &&
    Math.abs(quantityDelta) >= Math.max(10, batch.quantityBaseUnits / 2)
  ) {
    confirmReasonsBangla.push(
      `পরিমাণ ${batch.quantityBaseUnits} থেকে ${newQuantity} হচ্ছে`,
    );
  }
  if (newQuantity === 0 && batch.quantityBaseUnits > 0) {
    confirmReasonsBangla.push("এই ব্যাচের স্টক শূন্য হয়ে যাবে");
  }
  if (piecesPerStrip !== product.piecesPerStrip) {
    confirmReasonsBangla.push(
      `প্রতি স্ট্রিপে পিস ${product.piecesPerStrip} থেকে ${piecesPerStrip} হচ্ছে — সব ব্যাচের হিসাব বদলাবে`,
    );
  }
  const oldPrice =
    product.defaultMrpPerStripPaisa ?? product.defaultMrpPerBaseUnitPaisa;
  const newPrice =
    editedProduct.defaultMrpPerStripPaisa ??
    editedProduct.defaultMrpPerBaseUnitPaisa;
  if (oldPrice > 0 && Math.abs(newPrice - oldPrice) >= oldPrice / 2) {
    confirmReasonsBangla.push("বিক্রির দাম অনেকটা বদলে যাচ্ছে");
  }

  return {
    ok: true,
    plan: {
      product: editedProduct,
      batch: editedBatch,
      quantityDelta,
      looseDelta,
      priceChanged,
      needsConfirm: confirmReasonsBangla.length > 0,
      confirmReasonsBangla,
    },
  };
}

/** Split a batch quantity into sealed strips + loose pieces for the form. */
export function splitSealedLoose(
  batch: Pick<Batch, "quantityBaseUnits" | "looseQuantityBaseUnits">,
  piecesPerStrip: number,
): { sealedStrips: number; looseUnits: number } {
  if (piecesPerStrip <= 1) {
    return { sealedStrips: 0, looseUnits: batch.quantityBaseUnits };
  }
  const loose = Math.max(
    0,
    Math.min(batch.looseQuantityBaseUnits, batch.quantityBaseUnits),
  );
  const sealedPieces = batch.quantityBaseUnits - loose;
  const sealedStrips = Math.floor(sealedPieces / piecesPerStrip);
  // Any remainder that is not a full sealed strip counts as loose.
  return {
    sealedStrips,
    looseUnits: batch.quantityBaseUnits - sealedStrips * piecesPerStrip,
  };
}
