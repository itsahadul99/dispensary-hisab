export type BaseUnit =
  | 'piece'
  | 'bottle'
  | 'vial'
  | 'ampoule'
  | 'tube'
  | 'inhaler'
  | 'packet'
  | 'sachet';

export type SaleUnit = 'piece' | 'strip' | 'box' | 'base_unit';

export type PurchaseUnit = BaseUnit | 'strip' | 'box';

export type StorageType = 'normal' | 'fridge';

export type BatchStatus =
  | 'active'
  | 'expired'
  | 'quarantined'
  | 'returned'
  | 'finished';

export type StockMovementType =
  | 'opening_stock'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'damage'
  | 'lost'
  | 'count_adjustment'
  | 'expired_quarantine'
  | 'expired_destroyed'
  | 'sync_correction';

export type CashLedgerType =
  | 'opening_cash'
  | 'cash_sale'
  | 'customer_baki_payment'
  | 'supplier_payment'
  | 'shop_expense'
  | 'owner_took_cash'
  | 'owner_gave_cash'
  | 'customer_refund'
  | 'supplier_cash_return'
  | 'cash_difference_adjustment';

export type ExpirySeverity = 'safe' | 'warning_90' | 'critical_30' | 'expired';

export interface Product {
  id: string;
  brandName: string;
  genericName: string;
  strength: string;
  dosageForm: string;
  company: string;
  baseUnit: BaseUnit;
  piecesPerStrip: number;
  stripsPerBox: number;
  defaultMrpPerStripPaisa: number | null;
  defaultMrpPerBaseUnitPaisa: number;
  lowStockThresholdBaseUnits: number;
  isAntibiotic: boolean;
  isPrescriptionOnly: boolean;
  isControlled: boolean;
  storageType: StorageType;
  aliases: string[];
  barcode?: string | null;
  isActive: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Batch {
  id: string;
  productId: string;
  supplierId: string | null;
  batchNumber: string | null;
  /** Format: YYYY-MM */
  expiryYearMonth: string;
  mrpPerStripPaisa: number | null;
  mrpPerBaseUnitPaisa: number;
  costPerBaseUnitPaisa: number | null;
  /** Exact remaining batch cost in paisa; prevents per-unit rounding drift. */
  totalCostRemainingPaisa?: number | null;
  originalQuantityBaseUnits?: number;
  isDemo?: boolean;
  quantityBaseUnits: number;
  looseQuantityBaseUnits: number;
  status: BatchStatus;
  purchaseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovementDraft {
  productId: string;
  batchId: string | null;
  movementType: StockMovementType;
  quantityChangeBaseUnits: number;
  looseQuantityChange: number;
  referenceType: string;
  reason?: string | null;
}

export interface CashLedgerEvent {
  id: string;
  type: CashLedgerType;
  /** Positive for cash in, negative for cash out */
  amountPaisa: number;
  referenceType: string;
  referenceId: string | null;
  note: string | null;
  deviceId: string;
  createdAt: string;
  businessDate: string;
}

export type AppScreen =
  | 'home'
  | 'sale'
  | 'stock'
  | 'purchase'
  | 'cash'
  | 'suppliers'
  | 'reports'
  | 'settings';
