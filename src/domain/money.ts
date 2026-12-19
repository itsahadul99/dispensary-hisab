export type RoundingMode = 'exact' | 'round_down' | 'round_up';

export type DiscountInput =
  | { mode: 'taka'; amountPaisa: number }
  | { mode: 'percent'; percent: number };

export interface DiscountResult {
  discountPaisa: number;
  afterDiscountPaisa: number;
  highDiscountWarning: boolean;
}

export interface RoundingResult {
  finalTotalPaisa: number;
  roundingAdjustmentPaisa: number;
}

export type CashPaymentEvaluation =
  | {
      ok: true;
      cashReceivedPaisa: number;
      changePaisa: number;
      bakiPaisa: number;
    }
  | {
      ok: false;
      errorCode: 'INSUFFICIENT_PAYMENT';
      errorBangla: string;
      shortfallPaisa: number;
    };

/**
 * Ensures an integer paisa value; throws if non-finite or fractional.
 */
export function assertIntegerPaisa(paisa: number, label = 'amount'): number {
  if (!Number.isFinite(paisa) || !Number.isInteger(paisa)) {
    throw new Error(`Invalid integer paisa for ${label}: ${paisa}`);
  }
  return paisa;
}

/**
 * Converts a taka number or decimal string into integer paisa without float drift.
 * Example: "12.50" -> 1250, 19.99 -> 1999.
 */
export function takaToPaisa(taka: number | string): number {
  if (typeof taka === 'number') {
    if (!Number.isFinite(taka)) {
      throw new Error(`Invalid taka number: ${taka}`);
    }
    return Math.round(taka * 100);
  }

  const trimmed = taka.trim();
  if (trimmed === '') {
    return 0;
  }

  const match = /^([+-])?(\d+)(?:\.(\d*))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid taka string: "${taka}"`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const fracRaw = match[3] ?? '';
  const padded = (fracRaw + '000').slice(0, 3);
  const firstTwo = Number.parseInt(padded.slice(0, 2), 10);
  const thirdDigit = Number.parseInt(padded.slice(2, 3), 10);
  const roundedFrac = thirdDigit >= 5 ? firstTwo + 1 : firstTwo;

  return sign * (whole * 100 + roundedFrac);
}

/**
 * Formats integer paisa as a 2-decimal taka string (e.g., 1250 -> "12.50").
 */
export function paisaToTakaString(paisa: number): string {
  assertIntegerPaisa(paisa, 'paisaToTakaString');
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${whole}.${rem.toString().padStart(2, '0')}`;
}

/**
 * Formats integer paisa with Taka symbol for display: thousands separators,
 * paisa decimals only when non-zero, minus before the symbol.
 * 18600 -> "৳186", 188000 -> "৳1,880", 182 -> "৳1.82", -116582 -> "-৳1,165.82".
 */
export function formatTaka(paisa: number): string {
  assertIntegerPaisa(paisa, 'formatTaka');
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(paisa);
  const whole = Math.floor(abs / 100).toLocaleString('en-IN');
  const rem = abs % 100;
  return rem === 0
    ? `${sign}৳${whole}`
    : `${sign}৳${whole}.${rem.toString().padStart(2, '0')}`;
}

/**
 * Computes unit piece price in paisa (rounded to nearest paisa) for display.
 */
export function calculatePiecePricePaisa(
  mrpPerStripPaisa: number | null,
  mrpPerBaseUnitPaisa: number,
  piecesPerStrip: number,
): number {
  if (piecesPerStrip > 1 && mrpPerStripPaisa !== null) {
    assertIntegerPaisa(mrpPerStripPaisa, 'mrpPerStripPaisa');
    return Math.round(mrpPerStripPaisa / piecesPerStrip);
  }
  return assertIntegerPaisa(mrpPerBaseUnitPaisa, 'mrpPerBaseUnitPaisa');
}

/**
 * Computes line total MRP in integer paisa rounded to nearest paisa.
 * Uses exact rational numerator before rounding (e.g., 2500 * 3 / 15 = 500 paisa).
 */
export function calculateLineMrpPaisa(
  quantityBaseUnits: number,
  mrpPerStripPaisa: number | null,
  mrpPerBaseUnitPaisa: number,
  piecesPerStrip: number,
): number {
  if (quantityBaseUnits <= 0 || !Number.isInteger(quantityBaseUnits)) {
    throw new Error(`Invalid quantityBaseUnits: ${quantityBaseUnits}`);
  }
  if (piecesPerStrip > 1 && mrpPerStripPaisa !== null) {
    assertIntegerPaisa(mrpPerStripPaisa, 'mrpPerStripPaisa');
    return Math.round((mrpPerStripPaisa * quantityBaseUnits) / piecesPerStrip);
  }
  assertIntegerPaisa(mrpPerBaseUnitPaisa, 'mrpPerBaseUnitPaisa');
  return mrpPerBaseUnitPaisa * quantityBaseUnits;
}

/**
 * Applies taka or percentage discount, clamping final total >= 0.
 * Flags discounts exceeding 20% for owner confirmation.
 */
export function calculateDiscount(
  subtotalPaisa: number,
  discount?: DiscountInput | null,
): DiscountResult {
  assertIntegerPaisa(subtotalPaisa, 'subtotalPaisa');
  const safeSubtotal = Math.max(0, subtotalPaisa);
  if (!discount) {
    return {
      discountPaisa: 0,
      afterDiscountPaisa: safeSubtotal,
      highDiscountWarning: false,
    };
  }

  let rawDiscount = 0;
  if (discount.mode === 'taka') {
    rawDiscount = Math.max(0, assertIntegerPaisa(discount.amountPaisa, 'discount.amountPaisa'));
  } else {
    const pct = Math.max(0, discount.percent);
    rawDiscount = Math.round((safeSubtotal * pct) / 100);
  }

  const discountPaisa = Math.min(safeSubtotal, rawDiscount);
  const afterDiscountPaisa = Math.max(0, safeSubtotal - discountPaisa);
  const highDiscountWarning =
    safeSubtotal > 0 && discountPaisa * 100 > safeSubtotal * 20;

  return {
    discountPaisa,
    afterDiscountPaisa,
    highDiscountWarning,
  };
}

/**
 * Rounds an integer paisa total to whole taka (100 paisa) up, down, or exact,
 * returning the signed rounding adjustment in paisa.
 */
export function applyRounding(
  amountPaisa: number,
  mode: RoundingMode,
): RoundingResult {
  assertIntegerPaisa(amountPaisa, 'amountPaisa');
  let finalTotalPaisa = amountPaisa;
  if (mode === 'round_down') {
    finalTotalPaisa = Math.floor(amountPaisa / 100) * 100;
  } else if (mode === 'round_up') {
    finalTotalPaisa = Math.ceil(amountPaisa / 100) * 100;
  }

  return {
    finalTotalPaisa,
    roundingAdjustmentPaisa: finalTotalPaisa - amountPaisa,
  };
}

/**
 * Evaluates cash received vs final total, supporting rare customer baki notes.
 */
export function evaluateCashPayment(
  finalTotalPaisa: number,
  customerGavePaisa: number,
  isBakiNote = false,
): CashPaymentEvaluation {
  assertIntegerPaisa(finalTotalPaisa, 'finalTotalPaisa');
  assertIntegerPaisa(customerGavePaisa, 'customerGavePaisa');

  if (finalTotalPaisa < 0) {
    throw new Error('Final sale total cannot be negative');
  }
  if (customerGavePaisa < 0) {
    throw new Error('Customer gave amount cannot be negative');
  }

  if (customerGavePaisa >= finalTotalPaisa) {
    return {
      ok: true,
      cashReceivedPaisa: finalTotalPaisa,
      changePaisa: customerGavePaisa - finalTotalPaisa,
      bakiPaisa: 0,
    };
  }

  if (!isBakiNote) {
    return {
      ok: false,
      errorCode: 'INSUFFICIENT_PAYMENT',
      errorBangla: 'আরো টাকা লাগবে',
      shortfallPaisa: finalTotalPaisa - customerGavePaisa,
    };
  }

  return {
    ok: true,
    cashReceivedPaisa: customerGavePaisa,
    changePaisa: 0,
    bakiPaisa: finalTotalPaisa - customerGavePaisa,
  };
}

/** Forgiving taka text -> paisa for form fields; bad/negative input is 0. */
export function parseTaka(text: string): number {
  try {
    return Math.max(0, takaToPaisa(text || "0"));
  } catch {
    return 0;
  }
}
