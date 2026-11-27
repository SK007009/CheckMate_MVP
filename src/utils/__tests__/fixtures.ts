import type { BankEmiProfile } from '../../data/bankPlansDb';
import type { DetectedUiViolations, ExtractedScreenshotData } from '../../services/visionScanner';

/**
 * Shared fixtures for the EMI/trust suites.
 *
 * Two lender shapes are needed:
 *  - `plainLoanProfile` — reducing-balance loan with no GST on interest and no
 *    fee, so the IRR must reproduce the bank's quoted annual rate exactly. This
 *    is the shape banks publish in an amortisation table.
 *  - `cardProfile` — a credit-card EMI: ₹199 processing fee + 18% GST on that
 *    fee, and 18% GST on the monthly interest component.
 */

export const plainLoanProfile: BankEmiProfile = {
  id: 'test-plain-loan',
  displayName: 'Test Bank Personal Loan',
  aliases: ['test bank'],
  lenderType: 'NBFC_CARD',
  processingFee: {
    type: 'FLAT',
    flatAmountINR: 0,
    percentageRate: 0,
    gstApplicableOnFee: false,
  },
  nominalInterestRatesPa: { 3: 12, 6: 16, 9: 18, 12: 14, 18: 13.5, 24: 15 },
  gstOnMonthlyInterestPercent: 0,
  foreclosurePenaltyPercent: 0,
  rewardPointsBlockedOnEmi: false,
  hiddenClauses: [],
};

export const cardProfile: BankEmiProfile = {
  id: 'test-credit-card',
  displayName: 'Test Bank Credit Card',
  aliases: ['test bank card'],
  lenderType: 'CREDIT_CARD',
  processingFee: {
    type: 'FLAT',
    flatAmountINR: 199,
    percentageRate: 0,
    gstApplicableOnFee: true,
  },
  nominalInterestRatesPa: { 3: 16, 6: 16, 9: 16, 12: 16, 18: 16, 24: 16 },
  gstOnMonthlyInterestPercent: 18,
  foreclosurePenaltyPercent: 3,
  rewardPointsBlockedOnEmi: true,
  hiddenClauses: [],
};

/** The bank's own EMI formula: P·r / (1 − (1+r)^−n), r = annual rate / 1200. */
export function bankPublishedEmi(
  principal: number,
  annualRatePercent: number,
  months: number,
): number {
  const monthlyRate = annualRatePercent / 1200;
  if (monthlyRate === 0) return principal / months;
  return (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
}

/** (1 + r)^12 − 1 — the compounded rate for a quoted nominal annual rate. */
export function effectiveFromNominal(annualRatePercent: number): number {
  return (Math.pow(1 + annualRatePercent / 1200, 12) - 1) * 100;
}

export interface ScreenFacts {
  price: number;
  monthlyEmi: number;
  tenureMonths: number;
  isNoCost?: boolean;
  rateShownPa?: number;
  feeShownINR?: number;
  /** Merchant subvention / EMI interest discount printed next to the plan. */
  subvention?: number;
  /** Cash-only instant discount the page says EMI does not get. */
  forfeitedCashDiscount?: number;
  gstHidden?: boolean;
  aprShown?: boolean;
  dripFees?: Array<{ label: string; amountINR: number }>;
  preTicked?: Array<{ label: string; amountINR: number }>;
  urgency?: boolean;
  shaming?: boolean;
}

/** A screenshot extraction with only the facts a test cares about set. */
export function makeScreen(facts: ScreenFacts): ExtractedScreenshotData {
  const ui: DetectedUiViolations = {
    dripFeesFound: facts.dripFees ?? [],
    preTickedAddonsFound: facts.preTicked ?? [],
    hasFalseUrgencyTimer: facts.urgency ?? false,
    hasConfirmShaming: facts.shaming ?? false,
    isGstAndAprHiddenInFinePrint: facts.gstHidden ?? false,
    explicitAprShownOnScreen: facts.aprShown ?? false,
  };

  return {
    productName: 'Test product',
    platformName: 'Test Store',
    listedProductPriceINR: facts.price,
    emiOptionsShown: [
      {
        bankOrLenderName: 'Test Bank Credit Card',
        tenureMonths: facts.tenureMonths,
        monthlyEmiShownINR: facts.monthlyEmi,
        isMarkedNoCost: facts.isNoCost ?? false,
        nominalInterestRateShownPa: facts.rateShownPa,
        processingFeeShownINR: facts.feeShownINR,
        upfrontInterestDiscountShownINR: facts.subvention,
        forfeitedCashDiscountShownINR: facts.forfeitedCashDiscount,
      },
    ],
    detectedUiViolations: ui,
    rawFinePrintTextExtracted: [],
  };
}
