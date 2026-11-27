/**
 * CheckMate — Module 2
 * Deterministic EMI & True-APR Math Engine
 *
 * 100% pure TypeScript, zero LLM arithmetic. Every rupee and every basis point
 * here is computed from first principles:
 *
 *   1. Reducing-balance amortisation (interest on the opening balance each month)
 *   2. The bank's "no-cost" trick: it discounts the price upfront by the present
 *      value of the interest it will charge, so the consumer still repays
 *      principal + interest — and pays 18% GST on that interest every month.
 *   3. GST on the processing/convenience fee, sneaked add-ons, mandate charges.
 *   4. True effective APR from the consumer's cash-flow perspective, solved with
 *      50 Newton-Raphson iterations on the monthly IRR (bisection fallback).
 */

import type { BankEmiProfile } from '../data/bankPlansDb';
import { computeProcessingFeeBase } from '../data/bankPlansDb';

export interface EmiCalculationInput {
  /** Price the shopper sees on the product/checkout page, INR. */
  listedProductPrice: number;
  /** EMI tenure in months, e.g. 6. */
  tenureMonths: number;
  /** True when the offer is marketed as "No-Cost / 0% Interest EMI". */
  isAdvertisedNoCostEmi: boolean;
  /** Upfront merchant interest discount shown on the screenshot, if any. */
  extractedUpfrontDiscount?: number;
  /**
   * Merchant-funded EMI interest offset (the column that makes a plan "No-Cost").
   * It reduces what the BANK books; it is never a cost to the shopper.
   */
  merchantSubvention?: number;
  /**
   * A full-swipe / cash instant discount the shopper loses by choosing EMI.
   * This — not the merchant subvention — is the only real cost of paying later
   * at t = 0. Defaults to 0.
   */
  forfeitedCashDiscount?: number;
  /** Monthly instalment shown on the screenshot, if any. */
  extractedMonthlyEmi?: number;
  /** Unwanted insurance / packaging / coverage fees injected into the cart. */
  sneakedAddOnsTotal: number;
  bankProfile: BankEmiProfile;
  /** Manual override for the processing / convenience fee (ex-GST). */
  overrideProcessingFeeINR?: number;
  /** Manual override for the annual nominal reducing-balance rate. */
  overrideNominalRatePa?: number;
  /** @deprecated Use forfeitedCashDiscount. Kept for existing call sites. */
  forfeitedInstantDiscount?: number;
}

export interface AmortizationRow {
  month: number;
  openingBalance: number;
  interestComponent: number;
  principalComponent: number;
  /** 18% (or profile-specific) GST billed on the interest of this instalment. */
  gstOnInterest: number;
  /** EMI before GST — the number the bank advertises. */
  emiBase: number;
  /** What actually leaves the card/account this month. */
  actualMonthlyOutflow: number;
  closingBalance: number;
}

export interface EmiCalculationResult {
  tenureMonths: number;
  listedProductPrice: number;
  isAdvertisedNoCostEmi: boolean;
  nominalRatePa: number;
  monthlyRate: number;

  /** Principal the lender actually books after the merchant discount. */
  loanPrincipal: number;
  /** Upfront merchant discount that pays for the "0% interest" claim. */
  upfrontMerchantDiscount: number;
  /** Same rupees as upfrontMerchantDiscount, named for what it actually is. */
  merchantSubvention: number;
  /** Price the shopper compares against: listed price − forfeited cash discount. */
  shopperCashBaseline: number;
  /** Cash-only discount lost by choosing EMI (never the subvention). */
  forfeitedCashDiscount: number;
  /**
   * The bank's own gross nominal APR: solved on (bankPrincipal − fees) against
   * the same statement outflows, so it includes 18% GST on interest and the
   * merchant discount offset. A secondary caption — never the shopper's cost.
   */
  bankGrossNominalApr: number;
  /** The same bank-side rate, compounded monthly. */
  bankGrossEffectiveApr: number;
  /** Advertised instalment (before GST on interest). */
  emiBase: number;
  /** Instalment + first month's GST on interest = what the statement shows. */
  firstMonthOutflow: number;
  /** Instalment shown on the screenshot, when OCR found one. */
  extractedMonthlyEmi?: number;
  /** Difference between the screenshot instalment and our computed instalment. */
  emiVarianceVsScreenshot?: number;

  schedule: AmortizationRow[];

  processingFeeBase: number;
  gstOnProcessingFee: number;
  sneakedAddOnsTotal: number;
  totalUpfrontFee: number;

  totalEmiBasePaid: number;
  totalBankInterest: number;
  totalGstOnInterest: number;
  /** Every rupee that leaves the consumer: upfront fees + all instalments. */
  totalPaidViaEmi: number;
  /** The headline number: what this "0% offer" costs above the cash price. */
  hiddenExtraCostOverCash: number;
  /** Total GST extracted by the government out of this EMI (fee + interest GST). */
  totalGstBleed: number;

  /** Monthly IRR solved across the shopper's actual cash flows. */
  monthlyIrr: number;
  /** r_m × 12 in percent — apples-to-apples with the bank/merchant banner rate. */
  trueNominalApr: number;
  /** (1 + r_m)^12 − 1 in percent — the compounded annual cost. */
  trueEffectiveApr: number;
  /** The banner rate compounded monthly, kept for reference only. */
  bannerEffectiveApr: number;
  /** Banner nominal rate this plan quotes (0 for a No-Cost claim). */
  bannerRatePa: number;
  /** trueNominalApr − bannerRatePa in percentage points (nominal vs nominal). */
  aprGapPercent: number;
  /** @deprecated Use forfeitedCashDiscount. */
  forfeitedInstantDiscount: number;
  /** @deprecated Use trueEffectiveApr (EAR). Kept for existing call sites. */
  trueEffectiveAprPercent: number;

  isGenuinelyZeroCost: boolean;
  warnings: string[];
}

const MONTHLY_IRR_ITERATIONS = 50;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Preset-independent annuity helpers.
 */
export function presentValueOfAnnuity(instalment: number, monthlyRate: number, months: number): number {
  if (monthlyRate <= 0) return instalment * months;
  return instalment * ((1 - Math.pow(1 + monthlyRate, -months)) / monthlyRate);
}

export function equatedMonthlyInstalment(principal: number, monthlyRate: number, months: number): number {
  if (months <= 0) return 0;
  if (monthlyRate <= 0) return principal / months;
  const growth = Math.pow(1 + monthlyRate, months);
  return (principal * ((monthlyRate * growth) / (growth - 1)));
}

/**
 * Solves the monthly reducing-balance rate implied by a principal and a level
 * instalment. Returns 0 when the payments do not amortise more than the
 * principal (i.e. the implied rate is zero or negative).
 */
export function solveMonthlyRate(principal: number, payment: number, months: number): number {
  if (!(principal > 0) || !(payment > 0) || !(months > 0)) return 0;
  const presentValue = (rate: number): number =>
    rate <= 0 ? payment * months : payment * ((1 - Math.pow(1 + rate, -months)) / rate);

  // At 0% the consumer would repay payment × months. If that is not more than
  // the principal, there is no positive interest rate to solve for.
  if (presentValue(0) <= principal + 0.01) return 0;

  let low = 0;
  let high = 1; // 100% per month is far beyond any retail EMI scheme
  let guard = 0;
  while (presentValue(high) > principal && high < 10 && guard < 60) {
    high *= 2;
    guard += 1;
  }
  if (presentValue(high) > principal) return 0;

  for (let iteration = 0; iteration < 200; iteration += 1) {
    const mid = (low + high) / 2;
    if (presentValue(mid) > principal) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Derives the annual nominal rate from the upfront interest discount printed on
 * a "No-Cost EMI" page. The bank books (price − discount) and charges the
 * advertised price / tenure as the instalment; the rate that equates those two
 * is the lender's real internal rate.
 */
export function deriveNominalRateFromDiscount(
  listedProductPrice: number,
  upfrontDiscount: number,
  months: number,
): number {
  if (!(listedProductPrice > 0) || !(upfrontDiscount > 0) || !(months > 0)) return 0;
  const principal = listedProductPrice - upfrontDiscount;
  if (principal <= 0) return 0;
  const emi = listedProductPrice / months;
  const monthlyRate = solveMonthlyRate(principal, emi, months);
  const annual = monthlyRate * 12 * 100;
  return Number.isFinite(annual) && annual > 0 && annual <= 80 ? round2(annual) : 0;
}

/**
 * Derives the annual nominal rate from the monthly EMI printed on a standard
 * interest-bearing plan. This lets the screenshot's own instalment drive the
 * audit instead of a seeded lender rate.
 */
export function deriveNominalRateFromEmi(
  principal: number,
  monthlyEmi: number,
  months: number,
): number {
  if (!(principal > 0) || !(monthlyEmi > 0) || !(months > 0)) return 0;
  const monthlyRate = solveMonthlyRate(principal, monthlyEmi, months);
  const annual = monthlyRate * 12 * 100;
  return Number.isFinite(annual) && annual > 0 && annual <= 80 ? round2(annual) : 0;
}

/**
 * Monthly internal rate of return for the consumer's cash flows.
 * cashflows[i] is the outflow at the end of month (i + 1); cf0 is the net value
 * received at t = 0 (fair cash price of the goods minus upfront charges paid).
 *
 * f(i) = cf0 - Σ cashflows[t] / (1 + i)^t , solved with 50 Newton-Raphson steps
 * and a bracketed bisection fallback if the iteration leaves the valid domain.
 */
export function solveMonthlyIrr(cf0: number, cashflows: number[], initialGuess = 0.01): number {
  if (cf0 <= 0 || cashflows.length === 0) return 0;
  const totalOutflow = cashflows.reduce((sum, value) => sum + value, 0);
  if (totalOutflow <= cf0) return 0;

  const npv = (rate: number): number => {
    let discounted = 0;
    for (let index = 0; index < cashflows.length; index += 1) {
      discounted += cashflows[index] / Math.pow(1 + rate, index + 1);
    }
    return cf0 - discounted;
  };

  const derivative = (rate: number): number => {
    let value = 0;
    for (let index = 0; index < cashflows.length; index += 1) {
      value += ((index + 1) * cashflows[index]) / Math.pow(1 + rate, index + 2);
    }
    return value;
  };

  let rate = Math.min(Math.max(initialGuess, 0), 1);
  let converged = false;

  for (let iteration = 0; iteration < MONTHLY_IRR_ITERATIONS; iteration += 1) {
    const f = npv(rate);
    if (!Number.isFinite(f)) break;
    if (Math.abs(f) < 1e-7) {
      converged = true;
      break;
    }
    const slope = derivative(rate);
    if (!Number.isFinite(slope) || Math.abs(slope) < 1e-12) break;
    const next = rate - f / slope;
    if (!Number.isFinite(next) || next <= -0.9999 || next > 10) break;
    if (Math.abs(next - rate) < 1e-10) {
      rate = next;
      converged = true;
      break;
    }
    rate = next;
  }

  if (!converged) {
    // Bisection: npv is monotonically decreasing in the rate, so a bracket exists.
    let low = -0.9999;
    let high = 10;
    let fLow = npv(low);
    let fHigh = npv(high);
    if (Number.isFinite(fLow) && Number.isFinite(fHigh) && fLow * fHigh < 0) {
      for (let iteration = 0; iteration < 200; iteration += 1) {
        const mid = (low + high) / 2;
        const fMid = npv(mid);
        if (Math.abs(fMid) < 1e-9) {
          low = mid;
          high = mid;
          break;
        }
        if (fLow * fMid < 0) {
          high = mid;
          fHigh = fMid;
        } else {
          low = mid;
          fLow = fMid;
        }
      }
      rate = (low + high) / 2;
    }
  }

  return rate;
}

/** Converts a monthly IRR into the annualised effective percentage rate. */
export function annualiseMonthlyRate(monthlyRate: number): number {
  return (Math.pow(1 + monthlyRate, 12) - 1) * 100;
}

/**
 * The engine. Throws only on structurally impossible input (no price / no tenure).
 */
export function calculateEmiTruth(input: EmiCalculationInput): EmiCalculationResult {
  const warnings: string[] = [];
  const listedProductPrice = Math.max(0, input.listedProductPrice);
  const tenureMonths = Math.round(input.tenureMonths);

  if (listedProductPrice <= 0) {
    throw new Error('Listed product price must be greater than zero.');
  }
  if (!Number.isFinite(tenureMonths) || tenureMonths <= 0) {
    throw new Error('EMI tenure must be a positive number of months.');
  }

  const profile = input.bankProfile;
  const banner = Array.isArray(input.bankProfile.aliases) ? input.bankProfile : undefined;
  if (!banner) {
    warnings.push('Lender profile looks malformed — results use the seeded fallback assumptions.');
  }
  if (profile.id === 'generic-unknown-lender') {
    warnings.push(
      'No lender in the database matched this screenshot; market-standard credit-card terms are applied.',
    );
  }

  /* 1. Rate resolution ---------------------------------------------------- */
  const nominalRatePa =
    typeof input.overrideNominalRatePa === 'number' && Number.isFinite(input.overrideNominalRatePa)
      ? Math.max(0, input.overrideNominalRatePa)
      : resolveRate(profile, tenureMonths);
  const monthlyRate = nominalRatePa / (12 * 100);

  /* 2. Principal, merchant discount and advertised instalment ------------- */
  // Two different principals, and the whole audit depends on never mixing them:
  //   • the BANK books (price − merchant subvention) and amortises that amount;
  //   • the SHOPPER's alternative is (price − forfeited cash discount), because
  //     that lost discount is the only money they actually give up by choosing
  //     EMI. The subvention is the merchant's money, not the shopper's.
  const merchantSubventionInput =
    typeof input.merchantSubvention === 'number' && Number.isFinite(input.merchantSubvention)
      ? Math.max(0, input.merchantSubvention)
      : typeof input.extractedUpfrontDiscount === 'number' &&
          Number.isFinite(input.extractedUpfrontDiscount)
        ? Math.max(0, input.extractedUpfrontDiscount)
        : 0;

  // What the reducing-balance model itself implies the subvention must be.
  const modelImpliedSubvention =
    input.isAdvertisedNoCostEmi && monthlyRate > 0
      ? listedProductPrice -
        presentValueOfAnnuity(listedProductPrice / tenureMonths, monthlyRate, tenureMonths)
      : 0;

  let loanPrincipal: number;
  let upfrontMerchantDiscount = 0;
  let emiBase: number;

  if (input.isAdvertisedNoCostEmi && monthlyRate > 0) {
    emiBase = listedProductPrice / tenureMonths;
    const subvention = merchantSubventionInput > 0 ? merchantSubventionInput : modelImpliedSubvention;
    loanPrincipal = Math.max(0, listedProductPrice - subvention);
    upfrontMerchantDiscount = listedProductPrice - loanPrincipal;
  } else if (input.isAdvertisedNoCostEmi && monthlyRate === 0) {
    loanPrincipal = listedProductPrice;
    upfrontMerchantDiscount = 0;
    emiBase = listedProductPrice / tenureMonths;
  } else {
    loanPrincipal = listedProductPrice;
    upfrontMerchantDiscount = 0;
    emiBase = equatedMonthlyInstalment(loanPrincipal, monthlyRate, tenureMonths);
  }

  if (merchantSubventionInput > 0 && input.isAdvertisedNoCostEmi) {
    const drift = Math.abs(merchantSubventionInput - modelImpliedSubvention);
    if (drift > Math.max(50, modelImpliedSubvention * 0.05)) {
      warnings.push(
        `Screenshot shows a merchant subvention of ₹${round2(merchantSubventionInput)} but the reducing-balance model computes ₹${round2(modelImpliedSubvention)} for this tenure — verify the tenure and rate.`,
      );
    }
  }

  /* 3. Amortisation ------------------------------------------------------ */
  const gstOnInterestPercent = profile.gstOnMonthlyInterestPercent ?? 0;
  const schedule: AmortizationRow[] = [];
  let openingBalance = loanPrincipal;
  let totalBankInterest = 0;
  let totalGstOnInterest = 0;

  for (let month = 1; month <= tenureMonths; month += 1) {
    const interestComponent = openingBalance * monthlyRate;
    let principalComponent = emiBase - interestComponent;
    // Final instalment absorbs rounding/float drift so the schedule closes at 0.
    if (month === tenureMonths) principalComponent = openingBalance;
    const gstOnInterest = (interestComponent * gstOnInterestPercent) / 100;
    const closingBalance = Math.max(0, openingBalance - principalComponent);

    totalBankInterest += interestComponent;
    totalGstOnInterest += gstOnInterest;

    schedule.push({
      month,
      openingBalance: round2(openingBalance),
      interestComponent: round2(interestComponent),
      principalComponent: round2(principalComponent),
      gstOnInterest: round2(gstOnInterest),
      emiBase: round2(emiBase),
      actualMonthlyOutflow: round2(emiBase + gstOnInterest),
      closingBalance: round2(closingBalance),
    });

    openingBalance = closingBalance;
  }

  /* 4. Upfront outflows -------------------------------------------------- */
  const processingFeeBase =
    typeof input.overrideProcessingFeeINR === 'number' && Number.isFinite(input.overrideProcessingFeeINR)
      ? Math.max(0, input.overrideProcessingFeeINR)
      : computeProcessingFeeBase(profile, loanPrincipal);
  const gstOnProcessingFee = profile.processingFee.gstApplicableOnFee
    ? (processingFeeBase * 18) / 100
    : 0;
  const sneakedAddOnsTotal = Math.max(0, input.sneakedAddOnsTotal);
  const totalUpfrontFee = processingFeeBase + gstOnProcessingFee + sneakedAddOnsTotal;

  /* 5. True cost of credit (Newton-Raphson IRR over real cash flows) ------ */
  // The shopper's benchmark is paying cash TODAY at (price − forfeited cash
  // discount). The merchant subvention is not part of that benchmark: it is the
  // bank's offset, and it has already reduced loanPrincipal above.
  //   t = 0     goods worth shopperCashBaseline, minus fees + GST + add-ons.
  //   t = 1..n  instalment + 18% GST on that month's interest.
  const forfeitedCashDiscount = Math.max(
    0,
    typeof input.forfeitedCashDiscount === 'number' && Number.isFinite(input.forfeitedCashDiscount)
      ? input.forfeitedCashDiscount
      : typeof input.forfeitedInstantDiscount === 'number' &&
          Number.isFinite(input.forfeitedInstantDiscount)
        ? input.forfeitedInstantDiscount
        : 0,
  );
  const forfeitedInstantDiscount = forfeitedCashDiscount;
  const shopperCashBaseline = Math.max(0, listedProductPrice - forfeitedCashDiscount);
  const cashflows = schedule.map((row) => row.actualMonthlyOutflow);
  const netUpfrontAmount = shopperCashBaseline - totalUpfrontFee;
  const monthlyIrr = solveMonthlyIrr(
    netUpfrontAmount,
    cashflows,
    monthlyRate > 0 ? monthlyRate : 0.01,
  );

  // Two annualisations of the same monthly IRR — never mixed:
  //   nominal   = r_m × 12          → comparable with a banner rate
  //   effective = (1 + r_m)^12 − 1  → true compounded annual cost
  const trueNominalApr = monthlyIrr * 12 * 100;
  const trueEffectiveApr = annualiseMonthlyRate(monthlyIrr);

  // The bank's own side of the same statement flows: it books loanPrincipal,
  // pays the merchant, then collects the fee (less GST) and every instalment
  // plus GST on interest. Reported as a secondary caption only.
  const bankGrossIrr = solveMonthlyIrr(
    Math.max(0, loanPrincipal - totalUpfrontFee),
    cashflows,
    monthlyRate > 0 ? monthlyRate : 0.01,
  );
  const bankGrossNominalApr = bankGrossIrr * 12 * 100;
  const bankGrossEffectiveApr = annualiseMonthlyRate(bankGrossIrr);

  // The advertised rate annualised the same compounding way, for reference.
  const bannerRatePa = input.isAdvertisedNoCostEmi ? 0 : nominalRatePa;
  const bannerEffectiveApr = (Math.pow(1 + bannerRatePa / 100 / 12, 12) - 1) * 100;

  // Headline gap: nominal-to-nominal. An EAR-vs-banner gap would overstate the
  // difference purely because of monthly compounding.
  const aprGapPercent = trueNominalApr - bannerRatePa;

  const totalEmiBasePaid = emiBase * tenureMonths;
  const totalPaidViaEmi = totalUpfrontFee + totalEmiBasePaid + totalGstOnInterest;
  // Measured against paying cash, not against the sticker price: a forfeited
  // instant discount is money the shopper really gives up.
  const hiddenExtraCostOverCash = totalPaidViaEmi - shopperCashBaseline;
  const totalGstBleed = gstOnProcessingFee + totalGstOnInterest;
  const isGenuinelyZeroCost = Math.abs(hiddenExtraCostOverCash) < 1 && trueEffectiveApr < 0.05;

  if (input.isAdvertisedNoCostEmi && trueNominalApr > 1) {
    warnings.push(
      `Marketed as No-Cost EMI, but the all-inclusive nominal cost is ${trueNominalApr.toFixed(2)}% p.a. (${trueEffectiveApr.toFixed(2)}% EAR).`,
    );
  }
  if (gstOnInterestPercent === 0 && profile.lenderType !== 'NBFC_CARD') {
    warnings.push('GST on the interest component is set to 0 for a card profile — verify with the issuer.');
  }

  return {
    tenureMonths,
    listedProductPrice: round2(listedProductPrice),
    isAdvertisedNoCostEmi: input.isAdvertisedNoCostEmi,
    nominalRatePa,
    monthlyRate,
    loanPrincipal: round2(loanPrincipal),
    upfrontMerchantDiscount: round2(upfrontMerchantDiscount),
    merchantSubvention: round2(upfrontMerchantDiscount),
    shopperCashBaseline: round2(shopperCashBaseline),
    forfeitedCashDiscount: round2(forfeitedCashDiscount),
    bankGrossNominalApr: round2(bankGrossNominalApr),
    bankGrossEffectiveApr: round2(bankGrossEffectiveApr),
    emiBase: round2(emiBase),
    firstMonthOutflow: round2(emiBase + (schedule[0]?.gstOnInterest ?? 0)),
    extractedMonthlyEmi: input.extractedMonthlyEmi,
    emiVarianceVsScreenshot:
      typeof input.extractedMonthlyEmi === 'number'
        ? round2(emiBase - input.extractedMonthlyEmi)
        : undefined,
    processingFeeBase: round2(processingFeeBase),
    gstOnProcessingFee: round2(gstOnProcessingFee),
    sneakedAddOnsTotal: round2(sneakedAddOnsTotal),
    totalUpfrontFee: round2(totalUpfrontFee),
    totalEmiBasePaid: round2(totalEmiBasePaid),
    totalBankInterest: round2(totalBankInterest),
    totalGstOnInterest: round2(totalGstOnInterest),
    totalPaidViaEmi: round2(totalPaidViaEmi),
    hiddenExtraCostOverCash: round2(hiddenExtraCostOverCash),
    totalGstBleed: round2(totalGstBleed),
    schedule,
    monthlyIrr,
    trueNominalApr: round2(trueNominalApr),
    trueEffectiveApr: round2(trueEffectiveApr),
    bannerEffectiveApr: round2(bannerEffectiveApr),
    bannerRatePa: round2(bannerRatePa),
    aprGapPercent: round2(aprGapPercent),
    forfeitedInstantDiscount: round2(forfeitedInstantDiscount),
    trueEffectiveAprPercent: round2(trueEffectiveApr),
    isGenuinelyZeroCost,
    warnings,
  };
}

function resolveRate(profile: BankEmiProfile, tenureMonths: number): number {
  const exact = profile.nominalInterestRatesPa[tenureMonths];
  if (typeof exact === 'number' && Number.isFinite(exact)) return exact;
  const tenures = Object.keys(profile.nominalInterestRatesPa)
    .map((key) => Number(key))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (tenures.length === 0) return 16.0;
  const nearest = tenures.reduce((closest, candidate) =>
    Math.abs(candidate - tenureMonths) < Math.abs(closest - tenureMonths) ? candidate : closest,
  );
  return profile.nominalInterestRatesPa[nearest] ?? 16.0;
}

/** Convenience comparison across lenders for the same product. */
export function compareLendersAcrossProfiles(
  profiles: BankEmiProfile[],
  base: Omit<EmiCalculationInput, 'bankProfile'>,
): Array<{ profile: BankEmiProfile; result: EmiCalculationResult }> {
  return profiles.map((profile) => ({
    profile,
    result: calculateEmiTruth({ ...base, bankProfile: profile }),
  }));
}
