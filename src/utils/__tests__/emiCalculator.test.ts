/**
 * EMI math engine — the module under test is `src/lib/emiMathEngine.ts`
 * (this repo has no `src/utils/emiCalculator.ts`; the engine lives in `src/lib`).
 *
 * Tolerance policy: every APR assertion is checked to ±0.05 percentage points,
 * the precision a published rate carries when it is quoted to two decimals.
 */

import { describe, expect, it } from 'vitest';
import { calculateEmiTruth } from '../../lib/emiMathEngine';
import { bankPublishedEmi, cardProfile, effectiveFromNominal, plainLoanProfile } from './fixtures';

function expectWithin(actual: number, expected: number, tolerance = 0.05): void {
  const drift = Math.abs(actual - expected);
  expect(
    drift,
    `expected ${actual} to be within ${tolerance} of ${expected} (drift ${drift.toFixed(4)})`,
  ).toBeLessThanOrEqual(tolerance);
}

/**
 * Six bank-published reducing-balance plans. With no fee and no GST on interest,
 * the consumer's cash-flow IRR must land exactly on the bank's quoted rate, and
 * the effective rate must be that rate compounded monthly.
 */
const publishedPlans = [
  { price: 50_000, months: 6, rate: 16 },
  { price: 1_20_000, months: 12, rate: 14 },
  { price: 75_000, months: 9, rate: 18 },
  { price: 35_000, months: 3, rate: 12 },
  { price: 2_00_000, months: 24, rate: 15 },
  { price: 60_000, months: 18, rate: 13.5 },
];

describe('calculateEmiTruth — bank-published reducing-balance plans', () => {
  it.each(publishedPlans)(
    '₹$price over $months months at $rate% p.a.',
    ({ price, months, rate }) => {
      const calc = calculateEmiTruth({
        listedProductPrice: price,
        tenureMonths: months,
        isAdvertisedNoCostEmi: false,
        sneakedAddOnsTotal: 0,
        bankProfile: plainLoanProfile,
        overrideNominalRatePa: rate,
        overrideProcessingFeeINR: 0,
      });

      // 1. The instalment is the bank's own annuity formula, to the paisa.
      expectWithin(calc.emiBase, bankPublishedEmi(price, rate, months), 0.01);

      // 2. True nominal APR == the quoted rate when nothing is added on top.
      expectWithin(calc.trueNominalApr, rate);

      // 3. True effective APR == the quoted rate compounded monthly.
      expectWithin(calc.trueEffectiveApr, effectiveFromNominal(rate));

      // 4. The two annualisations are genuinely different measures.
      expect(calc.trueEffectiveApr).toBeGreaterThan(calc.trueNominalApr);

      // 5. Nothing is hidden: no fee, no GST, so the plan costs only interest.
      expect(calc.processingFeeBase).toBe(0);
      expect(calc.totalUpfrontFee).toBe(0);
      expectWithin(calc.totalPaidViaEmi, price + calc.totalBankInterest, 0.05);
      expect(calc.hiddenExtraCostOverCash).toBeGreaterThan(0);
      expect(calc.aprGapPercent).toBeCloseTo(0, 1);
    },
  );

  it('closes the amortisation schedule at zero and keeps principal exact', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 50_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: plainLoanProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 0,
    });

    const lastRow = calc.schedule[calc.schedule.length - 1];
    expect(lastRow.month).toBe(6);
    expectWithin(lastRow.closingBalance, 0, 0.01);

    const principalRepaid = calc.schedule.reduce((sum, row) => sum + row.principalComponent, 0);
    expectWithin(principalRepaid, 50_000, 0.05);

    // ₹50,000 at 16% for 6 months is the ₹8,726.51 instalment a bank quotes.
    expectWithin(calc.emiBase, 8_726.51, 0.01);
  });
});

describe('calculateEmiTruth — GST on interest and processing fees', () => {
  it('prices 18% GST on interest as real cost above the quoted rate', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 35_000,
      tenureMonths: 3,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 12,
      overrideProcessingFeeINR: 0,
    });

    // The stated rate is 12%, but the statement also carries 18% GST on interest.
    expectWithin(calc.trueNominalApr, 14.16);
    expectWithin(calc.trueEffectiveApr, 15.12);
    expect(calc.trueNominalApr).toBeGreaterThan(12);

    // GST is exactly 18% of the interest actually charged.
    expectWithin(calc.totalGstOnInterest, calc.totalBankInterest * 0.18, 0.02);
    expectWithin(calc.totalPaidViaEmi, 35_000 + calc.totalBankInterest + calc.totalGstOnInterest, 0.05);
  });

  it('₹50,000 / 6 months at 16% with a ₹199 + GST processing fee', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 50_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });

    expectWithin(calc.trueNominalApr, 20.55);
    expectWithin(calc.trueEffectiveApr, 22.6);

    expectWithin(calc.processingFeeBase, 199, 0.01);
    expectWithin(calc.gstOnProcessingFee, 35.82, 0.01);
    expectWithin(calc.totalUpfrontFee, 234.82, 0.01);
    expectWithin(calc.totalPaidViaEmi, 50_000 + calc.totalBankInterest + calc.totalGstOnInterest + 234.82, 0.05);
    expectWithin(calc.hiddenExtraCostOverCash, calc.totalPaidViaEmi - 50_000, 0.05);
    expect(calc.warnings.some((line) => /GST/i.test(line))).toBe(false);
  });

  it('adds a forfeited ₹3,000 instant discount to the cost of credit', () => {
    const withDiscount = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 0,
      forfeitedInstantDiscount: 3_000,
    });
    const withoutDiscount = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 0,
    });

    expect(withDiscount.forfeitedInstantDiscount).toBe(3_000);
    expectWithin(withDiscount.trueNominalApr, 37.27);
    expectWithin(withDiscount.trueEffectiveApr, 44.34);

    // Losing the cash-only discount can only raise the cost of credit.
    expect(withDiscount.trueNominalApr).toBeGreaterThan(withoutDiscount.trueNominalApr);
    expect(withDiscount.trueEffectiveApr).toBeGreaterThan(withoutDiscount.trueEffectiveApr);
    expectWithin(withDiscount.trueEffectiveApr, effectiveFromNominal(withDiscount.trueNominalApr), 0.05);
  });
});

describe('calculateEmiTruth — "No-Cost EMI" mechanics', () => {
  it('₹60,000 / 6 months at 16% No-Cost with ₹199 + GST fee and GST on interest', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: true,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });

    // The banner instalment is just price ÷ tenure; the interest hides in the
    // merchant discount the shopper never receives.
    expectWithin(calc.emiBase, 10_000, 0.01);
    expectWithin(calc.totalEmiBasePaid, 60_000, 0.01);
    expectWithin(calc.loanPrincipal, 57_296.65, 0.02);
    expectWithin(calc.upfrontMerchantDiscount, 2_703.35, 0.02);
    expectWithin(calc.upfrontMerchantDiscount + calc.loanPrincipal, 60_000, 0.02);

    // 18% GST on the interest is billed monthly and is never waived.
    expectWithin(calc.totalGstOnInterest, 486.6, 0.05);
    expectWithin(calc.totalGstOnInterest, calc.totalBankInterest * 0.18, 0.02);

    // Total outflow = instalments + fee + fee GST + interest GST.
    expectWithin(
      calc.totalPaidViaEmi,
      calc.totalEmiBasePaid + calc.processingFeeBase + calc.gstOnProcessingFee + calc.totalGstOnInterest,
      0.05,
    );
    expectWithin(calc.totalPaidViaEmi, 60_721.42, 0.05);
    expectWithin(calc.hiddenExtraCostOverCash, 721.42, 0.05);

    // The ₹2,703.35 subvention is the MERCHANT's offset to the bank, not the
    // shopper's cost. Measured against paying cash, the plan costs ~4.1% p.a.;
    // the ~20.3% figure is the bank's own gross rate and lives in a separate
    // field so the two can never be confused.
    expect(calc.merchantSubvention).toBe(calc.upfrontMerchantDiscount);
    expect(calc.forfeitedCashDiscount).toBe(0);
    expectWithin(calc.hiddenExtraCostOverCash, 721.42, 0.05);
    expectWithin(calc.trueNominalApr, 4.13);
    expectWithin(calc.trueEffectiveApr, 4.21);
    expectWithin(calc.bankGrossNominalApr, 20.33);
    expect(calc.bankGrossNominalApr).toBeGreaterThan(calc.trueNominalApr * 4);
    expect(calc.isGenuinelyZeroCost).toBe(false);
    expect(calc.warnings.some((line) => /No-Cost EMI/i.test(line))).toBe(true);
  });

  it('₹60,000 / 12 months No-Cost costs more than the 6-month version per year', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 12,
      isAdvertisedNoCostEmi: true,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });

    expectWithin(calc.emiBase, 5_000, 0.01);
    expectWithin(calc.loanPrincipal, 55_108.04, 0.02);
    expectWithin(calc.upfrontMerchantDiscount, 4_891.96, 0.02);
    expectWithin(calc.trueNominalApr, 3.44);
    expectWithin(calc.trueEffectiveApr, 3.5);
    expectWithin(calc.trueEffectiveApr, effectiveFromNominal(calc.trueNominalApr), 0.05);
    expectWithin(calc.bankGrossNominalApr, 19.71);
    expect(calc.hiddenExtraCostOverCash).toBeGreaterThan(700);
  });

  it('a genuinely zero-cost plan with no fee, no GST and no lost discount stays at 0%', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 24_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: true,
      sneakedAddOnsTotal: 0,
      bankProfile: plainLoanProfile,
      overrideNominalRatePa: 0,
      overrideProcessingFeeINR: 0,
    });

    expectWithin(calc.emiBase, 4_000, 0.01);
    expectWithin(calc.trueNominalApr, 0, 0.05);
    expectWithin(calc.trueEffectiveApr, 0, 0.05);
    expectWithin(calc.hiddenExtraCostOverCash, 0, 0.05);
    expect(calc.isGenuinelyZeroCost).toBe(true);
  });
});

describe('calculateEmiTruth — shopper baseline vs bank principal (regression)', () => {
  it('Amazon ₹3,29,900 · 3 months No-Cost · ₹9,655 subvention · ₹299 fee', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 329_900,
      tenureMonths: 3,
      isAdvertisedNoCostEmi: true,
      merchantSubvention: 9_655,
      forfeitedCashDiscount: 0,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 18,
      overrideProcessingFeeINR: 299,
    });

    // The bank books the price minus the merchant's interest offset.
    expectWithin(calc.loanPrincipal, 320_245, 0.01);
    expectWithin(calc.merchantSubvention, 9_655, 0.01);
    expectWithin(calc.totalBankInterest, 9_655.03, 0.05);
    expectWithin(calc.totalGstOnInterest, 1_737.91, 0.05);

    // The shopper's benchmark is the cash price itself: nothing was forfeited.
    expect(calc.shopperCashBaseline).toBe(329_900);
    expect(calc.forfeitedCashDiscount).toBe(0);

    // Fee + fee GST + 18% GST on interest = the real cost of saying "No-Cost".
    expectWithin(calc.hiddenExtraCostOverCash, 2_091, 1);
    expectWithin(calc.trueNominalApr, 3.81);
    expectWithin(calc.trueEffectiveApr, 3.87);

    // The bank's own gross side is reported separately and must never double as
    // the shopper's cost.
    expectWithin(calc.bankGrossNominalApr, 21.92);
    expect(calc.bankGrossNominalApr).toBeGreaterThan(calc.trueNominalApr * 4);
  });

  it('Amazon ₹2,39,590 · 6 months No-Cost · ₹10,795 subvention · ₹249 fee', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 239_590,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: true,
      merchantSubvention: 10_795,
      forfeitedCashDiscount: 0,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 249,
    });

    expectWithin(calc.loanPrincipal, 228_795, 0.01);
    expectWithin(calc.totalBankInterest, 10_794.94, 0.05);
    expectWithin(calc.hiddenExtraCostOverCash, 2_237, 1);
    expectWithin(calc.trueNominalApr, 3.2);
    expectWithin(calc.trueEffectiveApr, 3.25);
    expectWithin(calc.bankGrossNominalApr, 19.33);
  });

  it('Flipkart ₹2,19,999 · 3 months at 17% · ₹299 fee is a 21.05% plan', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 219_999,
      tenureMonths: 3,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 17,
      overrideProcessingFeeINR: 299,
    });

    // No subvention, no forfeiture: the bank and the shopper share one principal.
    expect(calc.merchantSubvention).toBe(0);
    expect(calc.loanPrincipal).toBe(219_999);
    expect(calc.shopperCashBaseline).toBe(219_999);
    expectWithin(calc.trueNominalApr, 21.05);
    expectWithin(calc.trueEffectiveApr, 23.2);
    expectWithin(calc.hiddenExtraCostOverCash, 7_743, 1);
    // With no merchant discount there is nothing to offset, so both views agree.
    expectWithin(calc.bankGrossNominalApr, calc.trueNominalApr, 0.01);
  });

  it('a ₹5,000 forfeited cash discount lifts both the extra cost and the APR', () => {
    const shared = {
      listedProductPrice: 329_900,
      tenureMonths: 3,
      isAdvertisedNoCostEmi: true,
      merchantSubvention: 9_655,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 18,
      overrideProcessingFeeINR: 299,
    } as const;

    const withoutDiscount = calculateEmiTruth({ ...shared, forfeitedCashDiscount: 0 });
    const withDiscount = calculateEmiTruth({ ...shared, forfeitedCashDiscount: 5_000 });

    expect(withDiscount.shopperCashBaseline).toBe(324_900);
    expect(withDiscount.forfeitedCashDiscount).toBe(5_000);
    expectWithin(withDiscount.hiddenExtraCostOverCash, 7_091, 1);
    expectWithin(
      withDiscount.hiddenExtraCostOverCash,
      withoutDiscount.hiddenExtraCostOverCash + 5_000,
      0.5,
    );
    expectWithin(withDiscount.trueNominalApr, 13.07);
    expectWithin(withDiscount.trueEffectiveApr, 13.89);
    expect(withDiscount.trueNominalApr).toBeGreaterThan(withoutDiscount.trueNominalApr + 8);

    // A cash-only discount never changes what the bank books.
    expectWithin(withDiscount.loanPrincipal, withoutDiscount.loanPrincipal, 0.01);
    expectWithin(withDiscount.bankGrossNominalApr, withoutDiscount.bankGrossNominalApr, 0.01);
  });
});
