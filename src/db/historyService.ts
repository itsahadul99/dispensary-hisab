import {
  buildPurchaseDetails,
  buildSaleDetails,
  todayProfitPaisa,
  type PurchaseDetail,
  type SaleDetail,
} from "../domain/reportDetails";
import { summarizeCashLedger } from "../domain/cashLedger";
import { db, type DispensaryDb } from "./database";
import { businessDateOf } from "./saleService";
import { returnsProfitImpactForDate } from "./returnService";

/** Today's completed sales with their items (report/home detail). */
export async function listTodaySaleDetails(
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<SaleDetail[]> {
  const businessDate = businessDateOf(asOfDate);
  const sales = await database.sales
    .where("businessDate")
    .equals(businessDate)
    .toArray();
  const items = await database.saleItems.toArray();
  return buildSaleDetails(sales, items, businessDate);
}

/** Recent completed sales with items, newest first. */
export async function listRecentSaleDetails(
  limit = 30,
  database: DispensaryDb = db,
): Promise<SaleDetail[]> {
  const [sales, items] = await Promise.all([
    database.sales.toArray(),
    database.saleItems.toArray(),
  ]);
  return buildSaleDetails(sales, items).slice(0, limit);
}

/** Purchases with lines + supplier, newest first (optionally one day). */
export async function listPurchaseDetails(
  businessDate?: string,
  limit = 30,
  database: DispensaryDb = db,
): Promise<PurchaseDetail[]> {
  const [purchases, items, products, suppliers] = await Promise.all([
    database.purchases.toArray(),
    database.purchaseItems.toArray(),
    database.products.toArray(),
    database.suppliers.toArray(),
  ]);
  return buildPurchaseDetails(
    purchases,
    items,
    products,
    suppliers,
    businessDate,
  ).slice(0, limit);
}

export interface TodaySummary {
  businessDate: string;
  cashSalesPaisa: number;
  expectedCashPaisa: number;
  /** Sum of known-cost item profit today; estimate, labelled as such. */
  profitPaisa: number;
  saleCount: number;
}

/** Real today figures for Home (never hardcoded zeros). */
export async function getTodaySummary(
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<TodaySummary> {
  const businessDate = businessDateOf(asOfDate);
  const [events, saleDetails] = await Promise.all([
    database.cashLedger.where("businessDate").equals(businessDate).toArray(),
    listTodaySaleDetails(database, asOfDate),
  ]);
  const summary = summarizeCashLedger(events);
  const returnImpact = await returnsProfitImpactForDate(businessDate, database);
  return {
    businessDate,
    cashSalesPaisa: summary.cashSalesPaisa,
    expectedCashPaisa: summary.expectedCashPaisa,
    profitPaisa: todayProfitPaisa(saleDetails) + returnImpact,
    saleCount: saleDetails.length,
  };
}
