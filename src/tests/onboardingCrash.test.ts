import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  isBatchExpired,
  productExpiredBadge,
} from "../domain/expiry";
import { previewCart } from "../domain/saleCart";
import {
  cashOutWarnings,
  deriveStartSteps,
  needsOnboardingWizard,
  openingCashState,
  postCloseSummary,
  startStepsComplete,
} from "../domain/onboarding";
import { DispensaryDb } from "../db/database";
import { addOpeningStock, addProduct, getSetupFacts } from "../db/repositories";
import { correctOpeningCash, getCashDayView } from "../db/cashService";

const asOf = new Date("2026-12-19T12:00:00");

describe("Sale crash regression: unknown-expiry quarantined batch", () => {
  it("isBatchExpired never throws on empty/invalid expiry", () => {
    expect(isBatchExpired("", asOf)).toBe(true);
    expect(isBatchExpired("12/2028", asOf)).toBe(true);
    expect(isBatchExpired("2028-12", asOf)).toBe(false);
  });

  it("productExpiredBadge ignores quarantined unknown-expiry stock", () => {
    expect(
      productExpiredBadge(
        [{ expiryYearMonth: "", quantityBaseUnits: 50, status: "quarantined" }],
        asOf,
      ),
    ).toBeNull();
    expect(
      productExpiredBadge(
        [
          { expiryYearMonth: "", quantityBaseUnits: 50, status: "quarantined" },
          { expiryYearMonth: "2026-10", quantityBaseUnits: 10, status: "active" },
        ],
        asOf,
      ),
    ).toBe("expired_only");
  });

  it("previewCart renders (no throw) with quarantined + expired batches", () => {
    const product = {
      id: "p1", brandName: "FirstDayTest", genericName: "", strength: "",
      dosageForm: "Tablet", company: "", baseUnit: "piece" as const,
      piecesPerStrip: 10, stripsPerBox: 10,
      defaultMrpPerStripPaisa: 2000, defaultMrpPerBaseUnitPaisa: 200,
      lowStockThresholdBaseUnits: 20, isAntibiotic: false,
      isPrescriptionOnly: false, isControlled: false,
      storageType: "normal" as const, aliases: [], barcode: null,
      isActive: true, isDemo: false,
      createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z",
    };
    const batch = (id: string, expiryYearMonth: string, status: string) => ({
      id, productId: "p1", supplierId: null, batchNumber: null,
      expiryYearMonth, mrpPerStripPaisa: 2000, mrpPerBaseUnitPaisa: 200,
      costPerBaseUnitPaisa: 100, totalCostRemainingPaisa: 5000,
      originalQuantityBaseUnits: 50, quantityBaseUnits: 50,
      looseQuantityBaseUnits: 0, status: status as never,
      purchaseId: null, isDemo: false,
      createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z",
    });
    const result = previewCart(
      [product],
      [batch("b1", "", "quarantined"), batch("b2", "2026-10", "active")],
      [{ productId: "p1", quantity: 1, unit: "piece" }],
      { asOfDate: asOf },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("EXPIRED_STOCK_ONLY");
  });
});

describe("onboarding derivations", () => {
  it("wizard only for fresh install without shop name", () => {
    expect(needsOnboardingWizard({ shopName: "", onboardingDone: false })).toBe(true);
    expect(needsOnboardingWizard({ shopName: "রহিম", onboardingDone: false })).toBe(false);
    expect(needsOnboardingWizard({ shopName: "", onboardingDone: true })).toBe(false);
  });

  it("start steps auto-tick and complete", () => {
    const none = deriveStartSteps({
      hasRealMedicine: false, hasRealStock: false, hasPurchase: false,
      hasSale: false, hasDayClose: false,
    });
    expect(none.every((s) => !s.done)).toBe(true);
    expect(startStepsComplete(none)).toBe(false);
    const all = deriveStartSteps({
      hasRealMedicine: true, hasRealStock: true, hasPurchase: true,
      hasSale: true, hasDayClose: true,
    });
    expect(startStepsComplete(all)).toBe(true);
    expect(all.map((s) => s.screen)).toEqual([
      "stock", "stock", "purchase", "sale", "cash",
    ]);
  });

  it("opening cash: prompt, banner after skip, done, next day prompts again", () => {
    const base = { hasOpeningCashToday: false, businessDate: "2026-12-19" };
    expect(openingCashState({ ...base, openingCashSkippedDate: null })).toBe("prompt");
    expect(
      openingCashState({ ...base, openingCashSkippedDate: "2026-12-19" }),
    ).toBe("banner");
    expect(
      openingCashState({ ...base, openingCashSkippedDate: "2026-12-18" }),
    ).toBe("prompt");
    expect(
      openingCashState({
        hasOpeningCashToday: true,
        openingCashSkippedDate: null,
        businessDate: "2026-12-19",
      }),
    ).toBe("done");
  });

  it("cash-out warnings gate negative drawer and advance", () => {
    expect(cashOutWarnings({ drawerPaisa: 77000, cashOutPaisa: 200000, billPaisa: 12000 }))
      .toEqual(["exceeds_drawer", "exceeds_bill"]);
    expect(cashOutWarnings({ drawerPaisa: 77000, cashOutPaisa: 12000, billPaisa: 12000 }))
      .toEqual([]);
    expect(cashOutWarnings({ drawerPaisa: -5000, cashOutPaisa: 1000 }))
      .toEqual(["exceeds_drawer"]);
    expect(cashOutWarnings({ drawerPaisa: 0, cashOutPaisa: 0, billPaisa: 0 }))
      .toEqual([]);
  });

  it("post-close divergence is explicit", () => {
    expect(postCloseSummary({ closedExpectedPaisa: 76000, currentExpectedPaisa: 76000 }))
      .toEqual({ laterEntriesPaisa: 0, diverged: false });
    expect(postCloseSummary({ closedExpectedPaisa: 76000, currentExpectedPaisa: -123000 }))
      .toEqual({ laterEntriesPaisa: -199000, diverged: true });
  });
});

describe("opening cash correction + setup facts (db)", () => {
  it("corrects today's opening cash with an audited adjustment", async () => {
    const database = new DispensaryDb(`test-onboard-${Date.now()}`);
    try {
      const first = await correctOpeningCash(100000, database, asOf);
      expect(first).toEqual({ previousPaisa: 0, adjustmentPaisa: 100000 });
      const fixed = await correctOpeningCash(80000, database, asOf);
      expect(fixed).toEqual({ previousPaisa: 100000, adjustmentPaisa: -20000 });
      const view = await getCashDayView(database, asOf);
      expect(view.hasOpeningCash).toBe(true);
      expect(view.summary.expectedCashPaisa).toBe(80000);
      const noop = await correctOpeningCash(80000, database, asOf);
      expect(noop.adjustmentPaisa).toBe(0);
    } finally {
      await database.delete();
    }
  });

  it("setup facts reflect a fresh shop with quarantined opening stock", async () => {
    const database = new DispensaryDb(`test-onboard2-${Date.now()}`);
    try {
      const product = await addProduct(
        {
          brandName: "FirstDayTest", genericName: "", strength: "",
          dosageForm: "Tablet", company: "", piecesPerStrip: 10,
          stripsPerBox: 10, mrpPerStripPaisa: 2000,
          mrpPerBaseUnitPaisa: 200, aliases: [],
        },
        database,
      );
      await addOpeningStock(
        {
          productId: product.id, sealedStrips: 5, looseUnits: 0,
          baseQuantity: 0, expiryYearMonth: "", totalCostPaisa: 6000,
        },
        database,
      );
      const facts = await getSetupFacts(database, asOf);
      expect(facts.shopName).toBe("");
      expect(facts.onboardingDone).toBe(false);
      expect(facts.hasRealMedicine).toBe(true);
      expect(facts.hasRealStock).toBe(true);
      expect(facts.hasOpeningCashToday).toBe(false);
      expect(needsOnboardingWizard(facts)).toBe(true);
    } finally {
      await database.delete();
    }
  });
});
