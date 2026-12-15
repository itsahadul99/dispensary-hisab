import { describe, expect, it } from 'vitest';
import {
  countNotesToPaisa,
  evaluateDayCloseDifference,
  summarizeCashLedger,
} from '../domain/cashLedger';
import {
  applyRounding,
  calculateDiscount,
  calculateLineMrpPaisa,
  calculatePiecePricePaisa,
  evaluateCashPayment,
  paisaToTakaString,
  takaToPaisa,
} from '../domain/money';

describe('Money & Cash Ledger Math (Section 9.8, 11, 20)', () => {
  it('converts taka to integer paisa without floating-point errors', () => {
    expect(takaToPaisa('12.50')).toBe(1250);
    expect(takaToPaisa('19.99')).toBe(1999);
    expect(takaToPaisa('0.005')).toBe(1);
    expect(takaToPaisa(3.6)).toBe(360);
    expect(paisaToTakaString(1250)).toBe('12.50');
    expect(paisaToTakaString(-40)).toBe('-0.40');
  });

  it('11. Strip MRP 12 taka, 10 piece, sell 3 piece -> total 3.60 taka (360 paisa)', () => {
    const piecePrice = calculatePiecePricePaisa(1200, 120, 10);
    expect(piecePrice).toBe(120);

    const lineTotal = calculateLineMrpPaisa(3, 1200, 120, 10);
    expect(lineTotal).toBe(360);
    expect(paisaToTakaString(lineTotal)).toBe('3.60');
  });

  it('handles repeating fractional piece prices cleanly (25 taka / 15 piece)', () => {
    expect(calculatePiecePricePaisa(2500, 167, 15)).toBe(167);
    expect(calculateLineMrpPaisa(1, 2500, 167, 15)).toBe(167);
    // 3 pieces of 25 taka / 15-piece strip = exact 5.00 taka (500 paisa)
    expect(calculateLineMrpPaisa(3, 2500, 167, 15)).toBe(500);
  });

  it('12. Customer gives 10 taka for 3.60 total -> change 6.40 taka (640 paisa)', () => {
    const evalRes = evaluateCashPayment(360, 1000);
    expect(evalRes.ok).toBe(true);
    if (evalRes.ok) {
      expect(evalRes.changePaisa).toBe(640);
      expect(paisaToTakaString(evalRes.changePaisa)).toBe('6.40');
      expect(evalRes.bakiPaisa).toBe(0);
    }
  });

  it('13. Rounding total 3.60 to 4.00 records +0.40 rounding adjustment', () => {
    const rounded = applyRounding(360, 'round_up');
    expect(rounded.finalTotalPaisa).toBe(400);
    expect(rounded.roundingAdjustmentPaisa).toBe(40);
    expect(paisaToTakaString(rounded.roundingAdjustmentPaisa)).toBe('0.40');

    const roundedDown = applyRounding(360, 'round_down');
    expect(roundedDown.finalTotalPaisa).toBe(300);
    expect(roundedDown.roundingAdjustmentPaisa).toBe(-60);
  });

  it('14. Discount cannot make total below 0 and flags >20% warning', () => {
    const hugeTakaDiscount = calculateDiscount(500, {
      mode: 'taka',
      amountPaisa: 1200,
    });
    expect(hugeTakaDiscount.discountPaisa).toBe(500);
    expect(hugeTakaDiscount.afterDiscountPaisa).toBe(0);
    expect(hugeTakaDiscount.highDiscountWarning).toBe(true);

    const normalPercent = calculateDiscount(1000, {
      mode: 'percent',
      percent: 10,
    });
    expect(normalPercent.discountPaisa).toBe(100);
    expect(normalPercent.afterDiscountPaisa).toBe(900);
    expect(normalPercent.highDiscountWarning).toBe(false);
  });

  it('15 & 16. Blocks underpayment without baki note; allows rare baki note recording only cash received', () => {
    const blocked = evaluateCashPayment(1000, 700, false);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.errorCode).toBe('INSUFFICIENT_PAYMENT');
      expect(blocked.errorBangla).toBe('আরো টাকা লাগবে');
      expect(blocked.shortfallPaisa).toBe(300);
    }

    const bakiAllowed = evaluateCashPayment(1000, 700, true);
    expect(bakiAllowed.ok).toBe(true);
    if (bakiAllowed.ok) {
      expect(bakiAllowed.cashReceivedPaisa).toBe(700);
      expect(bakiAllowed.bakiPaisa).toBe(300);
      expect(bakiAllowed.changePaisa).toBe(0);
    }
  });

  it('31. Expected drawer cash matches formula: 2000 + 14350 - 6000 - 300 - 5000 = 5050', () => {
    const summary = summarizeCashLedger([
      { type: 'opening_cash', amountPaisa: 200000 },
      { type: 'cash_sale', amountPaisa: 1435000 },
      { type: 'supplier_payment', amountPaisa: 600000 },
      { type: 'shop_expense', amountPaisa: 30000 },
      { type: 'owner_took_cash', amountPaisa: 500000 },
    ]);

    expect(summary.expectedCashPaisa).toBe(505000);
    expect(paisaToTakaString(summary.expectedCashPaisa)).toBe('5050.00');
  });

  it('32. Counts BDT notes accurately and requires reason when cash difference is non-zero', () => {
    const countedPaisa = countNotesToPaisa({
      1000: 3,
      500: 4,
      50: 1,
    });
    expect(countedPaisa).toBe(505000);

    const exact = evaluateDayCloseDifference(505000, 505000);
    expect(exact.valid).toBe(true);
    expect(exact.requiresReason).toBe(false);

    const mismatchNoReason = evaluateDayCloseDifference(505000, 500000);
    expect(mismatchNoReason.valid).toBe(false);
    expect(mismatchNoReason.requiresReason).toBe(true);
    expect(mismatchNoReason.differencePaisa).toBe(-5000);

    const mismatchWithReason = evaluateDayCloseDifference(
      505000,
      500000,
      'খরচ লেখা হয়নি',
    );
    expect(mismatchWithReason.valid).toBe(true);
  });
});
