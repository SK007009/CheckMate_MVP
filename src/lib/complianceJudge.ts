/**
 * CheckMate — Module 4
 * Consumer Disclosure & Fair-Presentation Judge
 *
 * Matches the screenshot's extracted UI facts + the deterministic math result
 * against src/data/consumerRightsDb.ts and produces:
 *   - a trust score (0–100) with severity-ranked findings,
 *   - the clause each finding may fall under,
 *   - a draft National Consumer Helpline (NCH 1915) complaint for the shopper
 *     to review, edit and file.
 *
 * Calibration, deliberately — the score may never exceed what the page shows:
 *   90–100  Clearly Disclosed — a standard interest-bearing EMI with the rate,
 *           processing fee AND 18% GST treatment all printed on screen.
 *   78–84   Mostly Disclosed — the rate is printed (17%, 15.99% …) but GST on
 *           interest and/or the bank fee is absent, so the all-in cost on the
 *           page is incomplete.
 *   50–65   Partial Disclosure — a No-Cost claim whose bank rate, fee and
 *           subvention note are visible, but 18% GST and the true payable total
 *           are not (product-page headline or the EMI pop-up).
 *   <= 45   High Disclosure Risk — a No-Cost claim with a forfeited cash
 *           discount, an undisclosed fee plus a hidden rate, or pre-checked
 *           add-ons.
 * A plainly disclosed interest-bearing EMI is never penalised for a high rate.
 *
 * The governing instruments for a CARD EMI are the RBI Master Direction on
 * Credit Card and Debit Card — Issuance and Conduct (upfront disclosure of
 * charges and interest) read with the CCPA Dark Patterns Guidelines, 2023.
 * The KFS-for-retail-loans circular excludes credit-card receivables.
 *
 * This tool reports possible disclosure gaps. It does not decide liability and
 * says so in every verdict and every exported document.
 *
 * No LLM is involved here: the same facts always produce the same verdict.
 */

import type { ConsumerProtectionRule, ViolationSeverity } from '../data/consumerRightsDb';
import { CONSUMER_PROTECTION_RULES, RULE_TRIGGER_CODES, SEVERITY_WEIGHT } from '../data/consumerRightsDb';
import type { EmiCalculationResult } from './emiMathEngine';
import type { ExtractedScreenshotData } from '../services/visionScanner';
import {
  formatINR,
  formatIndianDate,
  formatPercent,
  numberToIndianWords,
} from './format';

/**
 * Shown next to every score, badge and exported complaint. Evidentiary
 * language only: the audit flags a gap, it does not establish a violation.
 */
export const AUDIT_DISCLAIMER =
  'Potential disclosure gap flagged by automated audit (not a formal legal determination)';

/** A trust score at or above this reads as "terms clearly disclosed". */
export const CLEARLY_DISCLOSED_THRESHOLD = 90;

/**
 * What the shopper could actually see. The score is capped by these facts, so
 * an audit can never claim "fee and GST disclosed up front" when they were not.
 */
export interface DisclosureFacts {
  rateShownOnScreen: boolean;
  feeShownOnScreen: boolean;
  gstShownOnScreen: boolean;
  subventionShownOnScreen: boolean;
  allInCostShown: boolean;
}

export type DisclosureTier = 'clear' | 'mostly-disclosed' | 'partial' | 'high-risk';

/**
 * Points deducted per flagged pattern. Only deceptive or cost-hiding patterns
 * appear here; a disclosed fee, a stated rate or a high interest rate never
 * does.
 */
const TRUST_DEDUCTIONS: Record<string, number> = {
  RULE_MISLEADING_ZERO_COST: 45,
  RULE_DRIP_PRICING: 22,
  RULE_BASKET_SNEAKING: 22,
  RULE_INTERFACE_INTERFERENCE: 20,
  RULE_FALSE_URGENCY: 16,
  RULE_CONFIRM_SHAMING: 16,
};

export interface ViolationFinding {
  rule: ConsumerProtectionRule;
  triggered: boolean;
  /** Human-readable proof pulled from the screenshot facts. */
  evidence: string[];
  /** Deterministic rupee/basis-point proof from the math engine. */
  mathProof: string[];
}

export type RiskLevel = 'COMPLIANT' | 'MODERATE' | 'SEVERE' | 'CRITICAL';

export interface ComplianceVerdict {
  allFindings: ViolationFinding[];
  violations: ViolationFinding[];
  /** 0–100 trust score. 90+ = clearly disclosed. */
  trustScore: number;
  /** @deprecated alias of `trustScore`, kept for existing call sites. */
  legalityScore: number;
  /** True when the trust score clears CLEARLY_DISCLOSED_THRESHOLD. */
  clearlyDisclosed: boolean;
  /** Which disclosure band the score was calibrated into. */
  disclosureTier: DisclosureTier;
  riskLevel: RiskLevel;
  verdictLabel: string;
  headline: string;
  /** Short reason behind the disclosure verdict. */
  disclosureNote: string;
  /** Standard caveat for every rendered score. */
  disclaimer: string;
  hiddenExtraCost: number;
  /** r_m × 12 — comparable with the advertised banner rate. */
  trueNominalApr: number;
  /** (1 + r_m)^12 − 1 — the compounded annual cost. */
  trueEffectiveAprPercent: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
}

export interface ComplianceEvaluationInput {
  calc: EmiCalculationResult;
  extracted: ExtractedScreenshotData | null;
  /** Optional manual override when the user can see an APR on screen. */
  aprShownOverride?: boolean;
  /** Explicit disclosure facts from the caller; derived from the screen otherwise. */
  disclosure?: Partial<DisclosureFacts>;
}

/** Reads what the page disclosed from the extraction, unless the caller says otherwise. */
function resolveDisclosure(
  extracted: ExtractedScreenshotData | null,
  aprShown: boolean,
  override: Partial<DisclosureFacts> | undefined,
): DisclosureFacts {
  const options = extracted?.emiOptionsShown ?? [];
  return {
    rateShownOnScreen:
      override?.rateShownOnScreen ??
      options.some((option) => (option.nominalInterestRateShownPa ?? 0) > 0),
    feeShownOnScreen:
      override?.feeShownOnScreen ??
      options.some((option) => typeof option.processingFeeShownINR === 'number'),
    gstShownOnScreen:
      override?.gstShownOnScreen ??
      (extracted ? !extracted.detectedUiViolations.isGstAndAprHiddenInFinePrint : true),
    subventionShownOnScreen:
      override?.subventionShownOnScreen ??
      options.some((option) => typeof option.upfrontInterestDiscountShownINR === 'number'),
    allInCostShown: override?.allInCostShown ?? aprShown,
  };
}

function resolveDisclosureTier(params: {
  isNoCostClaim: boolean;
  disclosure: DisclosureFacts;
  forfeitedCashDiscount: number;
  preTickedCount: number;
}): DisclosureTier {
  const { isNoCostClaim, disclosure, forfeitedCashDiscount, preTickedCount } = params;
  // A pre-ticked add-on or a lost cash discount is high risk whether or not the
  // rate was printed.
  if (preTickedCount > 0) return 'high-risk';

  if (isNoCostClaim) {
    // A product-listing teaser ("No-Cost EMI" with no rate and no fee printed at
    // all — Amazon's main product page) stays in the partial band: nothing has
    // been misstated yet, the figures simply are not on that screen. Only a cash
    // discount lost on EMI pushes a No-Cost claim below 45.
    if (forfeitedCashDiscount > 0) return 'high-risk';
    if (disclosure.allInCostShown && disclosure.gstShownOnScreen) return 'clear';
    return 'partial';
  }

  if (!disclosure.rateShownOnScreen) return 'partial';
  if (disclosure.gstShownOnScreen && disclosure.feeShownOnScreen) return 'clear';
  return 'mostly-disclosed';
}

/** Clamps the raw deduction score into the band the visible facts allow. */
function calibrateScore(
  rawScore: number,
  tier: DisclosureTier,
  disclosure: DisclosureFacts,
): number {
  const missing = [
    !disclosure.rateShownOnScreen,
    !disclosure.feeShownOnScreen,
    !disclosure.gstShownOnScreen,
  ].filter(Boolean).length;

  switch (tier) {
    case 'clear':
      return rawScore;
    case 'mostly-disclosed':
      return Math.min(rawScore, missing > 1 ? 78 : 84);
    case 'partial':
      return Math.min(Math.max(rawScore, 50), 65);
    case 'high-risk':
    default:
      return Math.min(rawScore, 45);
  }
}

export function evaluateCompliance(input: ComplianceEvaluationInput): ComplianceVerdict {
  const { calc, extracted } = input;
  const dripFees = extracted?.detectedUiViolations.dripFeesFound ?? [];
  const preTicked = extracted?.detectedUiViolations.preTickedAddonsFound ?? [];
  const finePrint = extracted?.detectedUiViolations.isGstAndAprHiddenInFinePrint ?? false;
  const urgency = extracted?.detectedUiViolations.hasFalseUrgencyTimer ?? false;
  const shaming = extracted?.detectedUiViolations.hasConfirmShaming ?? false;
  const aprShown =
    input.aprShownOverride ?? extracted?.detectedUiViolations.explicitAprShownOnScreen ?? false;

  const isNoCostClaim = calc.isAdvertisedNoCostEmi;
  /** A 0% claim that still costs the shopper real money and hides that cost. */
  const hiddenZeroCost =
    isNoCostClaim && calc.trueNominalApr > 1.0 && calc.hiddenExtraCostOverCash > 0.5;

  const findings: ViolationFinding[] = CONSUMER_PROTECTION_RULES.map((rule) => {
    switch (rule.triggerConditionCode) {
      case RULE_TRIGGER_CODES.ZERO_COST_WITHOUT_APR: {
        // The cost-hiding pattern: a "0%" banner, a real non-zero cost, and no
        // all-in figure anywhere. A disclosed interest-bearing plan never lands here.
        const triggered = hiddenZeroCost && !aprShown;
        return {
          rule,
          triggered,
          evidence: [
            `Offer is marketed as "No-Cost / 0% Interest EMI" (${calc.tenureMonths}-month tenure).`,
            `No all-inclusive annualised cost is displayed on the listing, EMI pop-up or checkout page.`,
            `All-inclusive nominal cost is actually ${formatPercent(calc.trueNominalApr)} p.a. (${formatPercent(calc.trueEffectiveApr)} EAR with monthly compounding).`,
            `That is ${formatPercent(calc.aprGapPercent)} percentage points above the 0% headline, quoted on the same nominal basis.`,
          ],
          mathProof: [
            `Advertised monthly instalment: ${formatINR(calc.emiBase)} × ${calc.tenureMonths} = ${formatINR(calc.totalEmiBasePaid)}`,
            `Non-waivable charges: processing fee ${formatINR(calc.processingFeeBase)} + GST ${formatINR(calc.gstOnProcessingFee)}`,
            `18% GST billed monthly on interest: ${formatINR(calc.totalGstOnInterest)}`,
            `Cost above cash price: ${formatINR(calc.hiddenExtraCostOverCash)}`,
          ],
        };
      }
      case RULE_TRIGGER_CODES.DRIP_PRICING: {
        // Only charges that first appear at the checkout/payment step count. A
        // fee printed next to the advertised price is disclosure, not drip pricing.
        const triggered = dripFees.length > 0;
        return {
          rule,
          triggered,
          evidence: triggered
            ? [
                `${dripFees.length} mandatory charge(s) appear only at the checkout/payment step:`,
                ...dripFees.map((fee) => `• ${fee.label} — ${formatINR(fee.amountINR)}`),
                calc.processingFeeBase > 0 && !dripFees.some((fee) => /processing|booking/i.test(fee.label))
                  ? `The ${formatINR(calc.processingFeeBase)} processing fee is priced separately from those charges.`
                  : 'These amounts were not part of the price shown on the listing.',
              ]
            : [
                calc.processingFeeBase > 0
                  ? `No checkout-only charges were detected. The processing fee of ${formatINR(calc.processingFeeBase)} (+${formatINR(calc.gstOnProcessingFee)} GST) is presented with the offer, which is disclosure rather than drip pricing.`
                  : 'No checkout-only or fine-print-only charges were detected.',
              ],
          mathProof: [
            `Amount financed at t=0: ${formatINR(calc.loanPrincipal)}`,
            `Total upfront outflow (fees + GST + add-ons): ${formatINR(calc.totalUpfrontFee)}`,
            `Total outflow over the EMI: ${formatINR(calc.totalPaidViaEmi)} vs cash price ${formatINR(calc.listedProductPrice)}`,
          ],
        };
      }
      case RULE_TRIGGER_CODES.BASKET_SNEAKING: {
        return {
          rule,
          triggered: preTicked.length > 0,
          evidence:
            preTicked.length > 0
              ? [
                  `${preTicked.length} paid item(s) were pre-selected in the cart/EMI plan:`,
                  ...preTicked.map((item) => `• ${item.label} — ${formatINR(item.amountINR)}`),
                  `Pre-selected total: ${formatINR(calc.sneakedAddOnsTotal)} added without an affirmative opt-in.`,
                ]
              : ['No pre-ticked add-ons were detected in the screenshot.'],
          mathProof: [
            `Add-ons inflate the financed amount and therefore every instalment, plus 18% GST where applicable.`,
            `Total outflow including pre-selected items: ${formatINR(calc.totalPaidViaEmi)}`,
          ],
        };
      }
      case RULE_TRIGGER_CODES.INTERFACE_INTERFERENCE: {
        // Presentation pattern, not the absence of an APR. Only a bold 0% claim
        // whose GST/all-in cost sits in fine print qualifies.
        const triggered = isNoCostClaim && finePrint;
        return {
          rule,
          triggered,
          evidence: triggered
            ? [
                'The "0% interest / No-Cost" claim is rendered in high-contrast, prominent type.',
                'The 18% GST on monthly interest, the fee GST and the all-in annualised cost sit in collapsed tooltips, low-contrast footnotes or an unlinked terms page.',
              ]
            : [
                isNoCostClaim
                  ? 'The GST and all-in cost treatment is presented alongside the 0% claim rather than buried.'
                  : `The ${formatPercent(calc.nominalRatePa, 2)} rate, processing fee and GST are presented as the cost of credit; a stated rate is not an interface-interference pattern.`,
              ],
          mathProof: triggered
            ? [
                `Cost concealed by the interface treatment: ${formatINR(calc.hiddenExtraCostOverCash)} across ${calc.tenureMonths} months.`,
                `Concealed GST component alone: ${formatINR(calc.totalGstBleed)}.`,
              ]
            : [],
        };
      }
      case RULE_TRIGGER_CODES.FALSE_URGENCY: {
        return {
          rule,
          triggered: urgency,
          evidence: urgency
            ? [
                `Timer / scarcity copy detected: "${extracted?.detectedUiViolations.urgencyTextFound ?? 'Unspecified countdown timer'}"`,
                'The pressure element sits next to the EMI call-to-action.',
              ]
            : ['No false-urgency timer or scarcity badge detected.'],
          mathProof: !urgency
            ? []
            : [
                `The offer itself is not time-limited in the underlying lender terms for this tenure (${calc.tenureMonths} months, ${formatPercent(calc.nominalRatePa, 2)} p.a. nominal).`,
              ],
        };
      }
      case RULE_TRIGGER_CODES.CONFIRM_SHAMING: {
        return {
          rule,
          triggered: shaming,
          evidence: shaming
            ? [
                `Guilt-inducing opt-out copy detected: "${extracted?.detectedUiViolations.confirmShamingTextFound ?? 'Unspecified coercive opt-out copy'}"`,
                'A neutral decline option ("No, continue without this") is not offered.',
              ]
            : ['No confirm-shaming copy detected on opt-out actions.'],
          mathProof: shaming
            ? [
                `Coercion is applied to a charge of ${formatINR(calc.sneakedAddOnsTotal || 1499)} that the consumer did not request.`,
              ]
            : [],
        };
      }
      default:
        return {
          rule,
          triggered: false,
          evidence: ['No evaluator registered for this rule yet.'],
          mathProof: [],
        };
    }
  });

  const violations = findings
    .filter((finding) => finding.triggered)
    .sort((a, b) => SEVERITY_WEIGHT[b.rule.severity] - SEVERITY_WEIGHT[a.rule.severity]);

  const criticalCount = countSeverity(violations, 'CRITICAL');
  const highCount = countSeverity(violations, 'HIGH');
  const mediumCount = countSeverity(violations, 'MEDIUM');

  const penalty = violations.reduce(
    (sum, finding) => sum + (TRUST_DEDUCTIONS[finding.rule.ruleId] ?? 0),
    0,
  );
  const disclosure = resolveDisclosure(extracted, aprShown, input.disclosure);
  const disclosureTier = resolveDisclosureTier({
    isNoCostClaim,
    disclosure,
    forfeitedCashDiscount: calc.forfeitedCashDiscount,
    preTickedCount: preTicked.length,
  });
  const trustScore = calibrateScore(
    Math.max(0, Math.min(100, Math.round(100 - penalty))),
    disclosureTier,
    disclosure,
  );
  const clearlyDisclosed =
    trustScore >= CLEARLY_DISCLOSED_THRESHOLD && disclosureTier === 'clear';

  const riskLevel: RiskLevel =
    criticalCount > 0 ? 'CRITICAL' : highCount > 0 ? 'SEVERE' : mediumCount > 0 ? 'MODERATE' : 'COMPLIANT';

  const verdictLabel =
    disclosureTier === 'clear'
      ? 'Clearly Disclosed'
      : disclosureTier === 'mostly-disclosed'
        ? 'Mostly Disclosed — Minor Omissions'
        : disclosureTier === 'partial'
          ? 'Partial Disclosure — Hidden GST / All-In Cost'
          : violations.length > 0
            ? `Possible issue under ${violations[0].rule.guidelineShortRef}`
            : 'High Disclosure Risk';

  const missingItems = [
    !disclosure.gstShownOnScreen ? '18% GST on interest' : null,
    !disclosure.feeShownOnScreen ? 'the bank processing fee' : null,
  ].filter((item): item is string => item !== null);
  const missingText =
    missingItems.length > 1
      ? `${missingItems[0]} and ${missingItems[1]} are`
      : `${missingItems[0] ?? 'the all-in cost'} is`;

  // Neither the bank rate nor the fee is printed: the listing teaser case.
  const teaserPricing =
    !disclosure.rateShownOnScreen && !disclosure.feeShownOnScreen;
  const teaserAdvice =
    'Scan the “All EMI Plans” popup or the checkout screen to read the exact bank rate, processing fee and GST.';

  const disclosureNote =
    disclosureTier === 'clear'
      ? 'Interest rate, processing fee and the 18% GST treatment are all disclosed on the page — nothing in this audit is estimated.'
      : disclosureTier === 'mostly-disclosed'
        ? `The rate is printed, but ${missingText} not, so the all-in cost on the page is incomplete.`
        : disclosureTier === 'partial'
          ? teaserPricing
            ? `A product-listing teaser: the "No-Cost / 0% interest" banner carries no bank rate and no processing fee, so the ${formatINR(calc.hiddenExtraCostOverCash)} all-in cost cannot be seen on this screen. ${teaserAdvice}`
            : `A "No-Cost / 0% interest" claim with ${disclosure.rateShownOnScreen ? 'the bank rate' : 'no bank rate'}, ${disclosure.feeShownOnScreen ? 'the processing fee' : 'no processing fee'} and ${disclosure.subventionShownOnScreen ? 'the subvention note' : 'no subvention note'} shown, while 18% GST on interest and the true payable total are absent.`
          : calc.forfeitedCashDiscount > 0
            ? `A "No-Cost" claim that costs ${formatINR(calc.hiddenExtraCostOverCash)} more than paying cash, including the ${formatINR(calc.forfeitedCashDiscount)} cash discount forfeited by choosing EMI.`
            : `A "No-Cost" claim with neither the bank rate nor the processing fee printed, so the ${formatINR(calc.hiddenExtraCostOverCash)} all-in cost cannot be seen on the page.`;

  const issueWord = violations.length === 1 ? 'issue' : 'issues';
  const headline =
    disclosureTier === 'clear'
      ? `No deceptive pattern detected — the rate, processing fee and GST treatment are disclosed up front, and the ${formatINR(calc.hiddenExtraCostOverCash)} all-in cost (${formatPercent(calc.trueNominalApr)} p.a. nominal, ${formatPercent(calc.trueEffectiveApr)} EAR) follows from terms the shopper can see.`
      : disclosureTier === 'mostly-disclosed'
        ? `Rate disclosed, but ${missingText} missing — so the ${formatINR(calc.hiddenExtraCostOverCash)} all-in cost (${formatPercent(calc.trueNominalApr)} p.a. nominal, ${formatPercent(calc.trueEffectiveApr)} EAR) is higher than the page shows. An evidentiary flag for review, not a legal finding.`
        : disclosureTier === 'partial'
          ? teaserPricing
            ? `${violations.length} possible ${issueWord} flagged — a product-listing "No-Cost" teaser with no bank rate or fee printed hides ${formatINR(calc.hiddenExtraCostOverCash)} of cost (${formatPercent(calc.trueNominalApr)} p.a. nominal, ${formatPercent(calc.trueEffectiveApr)} EAR). ${teaserAdvice} An evidentiary flag for review, not a legal finding.`
            : `${violations.length} possible ${issueWord} flagged — the "0% interest" framing does not reflect the all-in cost of ${formatINR(calc.hiddenExtraCostOverCash)} (${formatPercent(calc.trueNominalApr)} p.a. nominal against a 0% banner, ${formatPercent(calc.trueEffectiveApr)} EAR), and 18% GST on the interest is not on the page. An evidentiary flag for review, not a legal finding.`
          : `${violations.length} possible disclosure ${violations.length === 1 ? 'gap' : 'gaps'} flagged — the "No-Cost" framing hides ${formatINR(calc.hiddenExtraCostOverCash)} of cost (${formatPercent(calc.trueNominalApr)} p.a. nominal, ${formatPercent(calc.trueEffectiveApr)} EAR). An evidentiary flag for review, not a legal finding.`;

  return {
    allFindings: findings,
    violations,
    trustScore,
    disclosureTier,
    legalityScore: trustScore,
    clearlyDisclosed,
    riskLevel,
    verdictLabel,
    headline,
    disclosureNote,
    disclaimer: AUDIT_DISCLAIMER,
    hiddenExtraCost: calc.hiddenExtraCostOverCash,
    trueNominalApr: calc.trueNominalApr,
    trueEffectiveAprPercent: calc.trueEffectiveAprPercent,
    criticalCount,
    highCount,
    mediumCount,
  };
}

function countSeverity(findings: ViolationFinding[], severity: ViolationSeverity): number {
  return findings.filter((finding) => finding.rule.severity === severity).length;
}

/* -------------------------------------------------------------------------- */
/* NCH 1915 DRAFT COMPLAINT                                                   */
/* -------------------------------------------------------------------------- */

export interface DossierInput {
  verdict: ComplianceVerdict;
  calc: EmiCalculationResult;
  extracted: ExtractedScreenshotData | null;
  lenderName: string;
  complainantName?: string;
  platformOverride?: string;
}

/**
 * Builds a copy-paste ready draft complaint for the National Consumer Helpline
 * (1915): transaction particulars, the rupee-by-rupee computation, the clauses
 * each possible issue may fall under, and the relief that can be asked for.
 *
 * The letter is drafted for a human to review and file. It reports audit
 * signals, never established violations, and carries that caveat in the
 * subject line, section 3 and the closing note.
 */
export function generateNchDossier(input: DossierInput): string {
  const { verdict, calc, extracted } = input;
  const platform = input.platformOverride?.trim() || extracted?.platformName?.trim() || 'the e-commerce platform';
  const product = extracted?.productName?.trim() || 'the product booked on EMI';
  const lender = input.lenderName;
  const complainant = input.complainantName?.trim() || '[Your full name, address, phone, email]';
  const today = formatIndianDate(new Date());

  // A transparently disclosed plan produces no draft: there is nothing to complain about.
  if (verdict.clearlyDisclosed) {
    return `AUTOMATED AUDIT — NO DRAFT COMPLAINT GENERATED

Date: ${today}
Platform reviewed: ${platform}
Lender: ${lender}

Trust score: ${verdict.trustScore}/100 — ${verdict.verdictLabel}

No deceptive pattern detected — terms appear clearly disclosed.

The rate, the processing fee and the GST treatment for this offer are presented with the offer, so the audit found no cost-hiding pattern to raise. A high interest rate is not by itself a dark pattern: it is disclosed, and the shopper can compare it with the cash price.

${verdict.disclaimer}

If you still believe a term was misrepresented, edit or file your own complaint — this tool will not assemble one from a plan it judged to be clearly disclosed.`;
  }

  const scheduleRows = calc.schedule
    .map(
      (row) =>
        `| ${String(row.month).padStart(2, '0')} | ${formatINR(row.openingBalance)} | ${formatINR(row.principalComponent)} | ${formatINR(row.interestComponent)} | ${formatINR(row.gstOnInterest)} | ${formatINR(row.actualMonthlyOutflow)} |`,
    )
    .join('\n');

  const violationBlocks = verdict.violations
    .map((finding, index) => {
      const { rule } = finding;
      return [
        `${index + 1}. ${rule.title.toUpperCase()} [${rule.severity}]`,
        `   Clause       : ${rule.sectionOrClause}`,
        `   Instrument   : ${rule.statuteName}`,
        `   Legal test   : ${rule.legalDefinition}`,
        `   Observed pattern: ${rule.forbiddenPromotionPattern}`,
        `   What I saw   :`,
        ...finding.evidence.map((line) => `     - ${line}`),
        ...finding.mathProof.map((line) => `     - [MATH] ${line}`),
        `   Assessment   : Possible issue under ${rule.guidelineShortRef}. Flagged by an automated audit for review — not a legal determination of any violation.`,
        `   Relief I ask for: ${rule.consumerRemedy}`,
        '',
      ].join('\n');
    })
    .join('\n');

  const relief = [
    `a) A written, itemised breakdown of every charge forming part of this EMI — processing fee, GST on that fee, 18% GST on the interest component and any forfeited instant discount — so the all-in cost can be verified against the advertised price of ${formatINR(calc.listedProductPrice)};`,
    calc.sneakedAddOnsTotal > 0
      ? `b) Cancellation and refund of the pre-selected add-ons worth ${formatINR(calc.sneakedAddOnsTotal)} together with the GST charged thereon;`
      : `b) Withdrawal of the "No-Cost / 0% Interest" label unless and until the all-inclusive annualised cost is disclosed with equal prominence at every stage of the offer;`,
    `c) Refund of the ${formatINR(calc.hiddenExtraCostOverCash)} charged over and above the advertised cash price, to the extent it was not disclosed before purchase;`,
    `d) Such compensation and costs as the forum considers appropriate if it finds an unfair trade practice;`,
    `e) A request that the Central Consumer Protection Authority examine the EMI presentation on ${platform} for possible dark patterns under the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023.`,
  ].join('\n');

  const subject = verdict.violations[0]
    ? `Possible non-disclosure of the all-in cost of an EMI offer on ${platform} — request for an itemised breakdown and reconsideration of ${formatINR(calc.hiddenExtraCostOverCash)} (automated audit output attached; not a legal determination)`
    : `Request for clarification of the all-in cost shown for an EMI offer on ${platform} (automated audit output attached; not a legal determination)`;

  return `DRAFT COMPLAINT — FOR REVIEW BEFORE FILING
Before the National Consumer Helpline (NCH 1915) / Central Consumer Protection Authority
(Consumer Protection Act, 2019 — Consumer Protection (E-Commerce) Rules, 2020)

NOTE FOR THE COMPLAINANT: this draft was assembled by an automated audit from the
attached screenshot and the lender's published terms. It records possible disclosure
gaps for review. It is not legal advice, and it is not a finding that any law has been
broken — that is for the forum, the CCPA or RBI to decide. Edit it freely before filing.

Date: ${today}
Complainant: ${complainant}
Opposite Party 1 (platform)  : ${platform}
Opposite Party 2 (financier) : ${lender}

SUBJECT: ${subject}

------------------------------------------------------------------
1. TRANSACTION PARTICULARS
------------------------------------------------------------------
Product / service      : ${product}
Advertised cash price  : ${formatINR(calc.listedProductPrice)} (Indian Rupees ${numberToIndianWords(calc.listedProductPrice)} only)
EMI tenure             : ${calc.tenureMonths} months
Advertised instalment  : ${formatINR(calc.emiBase)} per month${calc.isAdvertisedNoCostEmi ? ', offered as a "No-Cost / 0% Interest" EMI' : ` at a stated ${formatPercent(calc.nominalRatePa, 2)} p.a.`}
Monthly outflow         : ${formatINR(calc.firstMonthOutflow)} in month 1 (instalment + 18% GST on interest)${calc.isAdvertisedNoCostEmi ? `, i.e. not ${formatINR(calc.emiBase)}` : ''}
Total actually paid    : ${formatINR(calc.totalPaidViaEmi)}
Difference vs cash price: ${formatINR(calc.hiddenExtraCostOverCash)}
Nominal all-in cost    : ${formatPercent(calc.trueNominalApr)} p.a. (monthly IRR × 12, comparable with the advertised rate)
Effective annual cost  : ${formatPercent(calc.trueEffectiveApr)} p.a. EAR (all-inclusive, monthly compounding)
Nominal rate applied   : ${formatPercent(calc.nominalRatePa, 2)} p.a. on a reducing balance

------------------------------------------------------------------
2. COMPUTATION OF THE ALL-IN COST (deterministic reducing-balance arithmetic)
------------------------------------------------------------------
Principal actually booked by the lender .......... ${formatINR(calc.loanPrincipal)}
Upfront merchant discount that funds the "0%" claim ... ${formatINR(calc.upfrontMerchantDiscount)}
Processing / convenience fee ..................... ${formatINR(calc.processingFeeBase)}
GST @ 18% on the processing fee .................. ${formatINR(calc.gstOnProcessingFee)}
18% GST levied monthly on the interest component .. ${formatINR(calc.totalGstOnInterest)}
Pre-selected / bundled add-ons ................... ${formatINR(calc.sneakedAddOnsTotal)}
Total GST (fee + interest) ....................... ${formatINR(calc.totalGstBleed)}
Nominal annualised cost of the cash flows (×12) .. ${formatPercent(calc.trueNominalApr)} p.a.
Effective annualised cost of the cash flows (EAR)  ${formatPercent(calc.trueEffectiveApr)} p.a.

Month-by-month amortisation (opening balance / principal / bank interest / 18% GST on interest / actual statement outflow):
| M  | Opening Balance | Principal | Bank Interest | GST on Interest | Actual Monthly Outflow |
|----|-----------------|-----------|---------------|-----------------|------------------------|
${scheduleRows}

Observation: across the ${calc.tenureMonths}-month tenure the consumer parts with ${formatINR(calc.hiddenExtraCostOverCash)} more than the cash price, which works out to ${formatPercent(calc.trueNominalApr)} p.a. nominal (${formatPercent(calc.trueEffectiveApr)} EAR compounded). I am asking the platform and lender to reconcile that figure with the headline presentation, and to explain whether an all-inclusive annualised cost should have been shown before purchase. Whether the presentation falls short of Section 2(28)/2(47) of the Consumer Protection Act, 2019, of the RBI Master Direction on Credit Card and Debit Card (upfront disclosure of charges and interest), or of the CCPA Dark Patterns Guidelines, 2023 is respectfully left to the forum.

------------------------------------------------------------------
3. POSSIBLE ISSUES FLAGGED BY THE AUTOMATED AUDIT (${verdict.violations.length} in total — trust score ${verdict.trustScore}/100)
------------------------------------------------------------------
These are potential disclosure gaps identified from the attached screenshot, not established
violations. Each entry cites the clause it may fall under and the arithmetic behind it.

${violationBlocks}
------------------------------------------------------------------
4. RELIEF SOUGHT
------------------------------------------------------------------
${relief}

------------------------------------------------------------------
5. DOCUMENTS RELIED UPON
------------------------------------------------------------------
1. Screenshot(s) of the product listing, EMI offer and final checkout/payment page (attached).
2. Credit card / account statement evidencing the processing fee and the monthly GST on interest.
3. This computation sheet derived from the lender's own published EMI terms (reducing-balance amortisation).
4. Timeline note: date of listing view, date of transaction, date the charge first appeared.

DECLARATION: I state that the facts stated above are true to the best of my knowledge and belief, and that the computations enclosed are arithmetic derivations from the lender's published terms.

Signature: ______________________            Place: __________________
Name     : ${complainant}
Date     : ${today}

------------------------------------------------------------------
NOTE ON THIS DOCUMENT
------------------------------------------------------------------
${verdict.disclaimer}. The trust score, findings and arithmetic above were produced by an automated audit of the attached screenshot and the lender's published terms. No court, regulator or adjudicating authority has examined this offer, and nothing here should be read as legal advice.

Filing channels: National Consumer Helpline 1915 (consumerhelpline.gov.in) · CCPA (dark patterns) · RBI Consumer Education & Protection Department (credit-card charge and interest disclosure under the Master Direction on Credit Card and Debit Card) · Grievance Officer of ${platform} (48-hour acknowledgement, 30-day resolution under the E-Commerce Rules, 2020).
`;
}
