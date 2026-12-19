import type { BaseUnit, PurchaseUnit, SaleUnit } from './types';

export interface PackSpec {
  baseUnit: BaseUnit;
  piecesPerStrip: number;
  stripsPerBox: number;
}

export interface StockDisplay {
  sealedStrips: number;
  looseUnits: number;
  totalBaseUnits: number;
  /** Human-readable stock display, e.g. "11 strip + 7 piece" */
  label: string;
}

export interface StockDeductionResult {
  newTotalBaseUnits: number;
  newLooseBaseUnits: number;
  stripsOpened: number;
  usedLooseFallback: boolean;
}

export function convertSaleUnitToBaseUnits(
  quantity: number,
  unit: SaleUnit,
  pack: PackSpec,
): number {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error(`Quantity must be a positive integer, got ${quantity}`);
  }
  if (pack.piecesPerStrip < 1 || pack.stripsPerBox < 1) {
    throw new Error('Invalid pack configuration');
  }

  switch (unit) {
    case 'piece':
    case 'base_unit':
      return quantity;
    case 'strip':
      return quantity * pack.piecesPerStrip;
    case 'box':
      return quantity * pack.stripsPerBox * pack.piecesPerStrip;
  }
}

export function convertPurchaseUnitToBaseUnits(
  quantity: number,
  unit: PurchaseUnit,
  pack: PackSpec,
): number {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error(`Purchase quantity must be a non-negative integer, got ${quantity}`);
  }
  if (unit === 'strip') {
    return quantity * pack.piecesPerStrip;
  }
  if (unit === 'box') {
    return quantity * pack.stripsPerBox * pack.piecesPerStrip;
  }
  return quantity;
}

const BASE_UNIT_BANGLA: Record<BaseUnit, string> = {
  piece: 'পিস',
  bottle: 'বোতল',
  vial: 'ভায়াল',
  ampoule: 'অ্যাম্পুল',
  tube: 'টিউব',
  inhaler: 'ইনহেলার',
  packet: 'প্যাকেট',
  sachet: 'স্যাশে',
};

/**
 * Formats stock in human-readable form ("11 স্ট্রিপ + 7 পিস" or "12 বোতল").
 * Keeps loose returns as loose rather than pretending loose pieces form a sealed strip.
 */
export function formatStockDisplay(
  totalBaseUnits: number,
  looseBaseUnits: number,
  piecesPerStrip: number,
  baseUnit: BaseUnit = 'piece',
): StockDisplay {
  if (piecesPerStrip <= 1) {
    return {
      sealedStrips: 0,
      looseUnits: totalBaseUnits,
      totalBaseUnits,
      label: `${totalBaseUnits} ${BASE_UNIT_BANGLA[baseUnit]}`,
    };
  }

  if (totalBaseUnits < 0) {
    return {
      sealedStrips: 0,
      looseUnits: totalBaseUnits,
      totalBaseUnits,
      label: `${totalBaseUnits} ${BASE_UNIT_BANGLA[baseUnit]} (কম আছে)`,
    };
  }

  const safeLoose = Math.max(0, Math.min(looseBaseUnits, totalBaseUnits));
  const sealedStrips = Math.max(
    0,
    Math.floor((totalBaseUnits - safeLoose) / piecesPerStrip),
  );
  // Any non-strip-aligned remainder beyond sealedStrips * piecesPerStrip stays as loose
  const looseUnits = totalBaseUnits - sealedStrips * piecesPerStrip;

  const parts: string[] = [];
  if (sealedStrips > 0) {
    parts.push(`${sealedStrips} স্ট্রিপ`);
  }
  if (looseUnits > 0 || parts.length === 0) {
    parts.push(`${looseUnits} ${BASE_UNIT_BANGLA[baseUnit]}`);
  }

  return {
    sealedStrips,
    looseUnits,
    totalBaseUnits,
    label: parts.join(' + '),
  };
}

/**
 * Deducts piece/base-unit sale quantities from loose pieces first, opening
 * the minimum number of sealed strips only when loose pieces are not enough.
 */
export function applyLooseFirstDeduction(
  currentTotal: number,
  currentLoose: number,
  sellQty: number,
  piecesPerStrip: number,
): StockDeductionResult {
  if (sellQty <= 0 || sellQty > currentTotal) {
    throw new Error(
      `Cannot deduct ${sellQty} from batch total ${currentTotal}`,
    );
  }

  if (piecesPerStrip <= 1) {
    return {
      newTotalBaseUnits: currentTotal - sellQty,
      newLooseBaseUnits: 0,
      stripsOpened: 0,
      usedLooseFallback: false,
    };
  }

  if (sellQty <= currentLoose) {
    return {
      newTotalBaseUnits: currentTotal - sellQty,
      newLooseBaseUnits: currentLoose - sellQty,
      stripsOpened: 0,
      usedLooseFallback: false,
    };
  }

  const needFromSealed = sellQty - currentLoose;
  const stripsOpened = Math.ceil(needFromSealed / piecesPerStrip);
  const newLooseBaseUnits =
    currentLoose + stripsOpened * piecesPerStrip - sellQty;

  return {
    newTotalBaseUnits: currentTotal - sellQty,
    newLooseBaseUnits,
    stripsOpened,
    usedLooseFallback: false,
  };
}

/**
 * Deducts sealed strip / box quantities from sealed stock first.
 * Only dips into loose pieces when sealed stock is insufficient and caller permits it.
 */
export function applySealedFirstDeduction(
  currentTotal: number,
  currentLoose: number,
  sellQty: number,
  piecesPerStrip: number,
): StockDeductionResult {
  if (sellQty <= 0 || sellQty > currentTotal) {
    throw new Error(
      `Cannot deduct ${sellQty} from batch total ${currentTotal}`,
    );
  }

  if (piecesPerStrip <= 1) {
    return {
      newTotalBaseUnits: currentTotal - sellQty,
      newLooseBaseUnits: 0,
      stripsOpened: 0,
      usedLooseFallback: false,
    };
  }

  const sealedAvailable = Math.max(0, currentTotal - currentLoose);
  if (sellQty <= sealedAvailable) {
    return {
      newTotalBaseUnits: currentTotal - sellQty,
      newLooseBaseUnits: currentLoose,
      stripsOpened: 0,
      usedLooseFallback: false,
    };
  }

  const neededFromLoose = sellQty - sealedAvailable;
  const newLooseBaseUnits = Math.max(0, currentLoose - neededFromLoose);

  return {
    newTotalBaseUnits: currentTotal - sellQty,
    newLooseBaseUnits,
    stripsOpened: 0,
    usedLooseFallback: true,
  };
}
