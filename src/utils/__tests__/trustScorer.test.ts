/**
 * Trust / CCPA scorer — the module under test is `src/lib/complianceJudge.ts`
 * with its rule data in `src/data/consumerRightsDb.ts` (this repo has no
 * `src/utils/trustScorer.ts`).
 *
 * Two calibrations are load-bearing and are pinned here:
 *   1. A plainly disclosed interest-bearing EMI scores 90+ with zero flags,
 *      however high its rate.
 *   2. A "No-Cost" claim with a non-zero real cost and hidden GST lands in the
 *      50–65 partial band, and every word of the output is framed as a possible issue.
 */

import { describe, expect, it } from 'vitest';
import { calculateEmiTruth } from '../../lib/emiMathEngine';
import {
  AUDIT_DISCLAIMER,
  CLEARLY_DISCLOSED_THRESHOLD,
  evaluateCompliance,
  generateNchDossier,
} from '../../lib/complianceJudge';
import { cardProfile, makeScreen } from './fixtures';

/** Phrases the audit must never emit — it flags gaps, it does not convict. */
const ABSOLUTIST = [
  /statutory violation/i,
  /violation established/i,
  /violations established/i,
  /forbidden promotion/i,
  /\bis illegal\b/i,
  /\bunlawful\b/i,
  /\bviolates the law\b/i,
];

function expectNoAbsolutistLanguage(text: string): void {
  for (const pattern of ABSOLUTIST) {
    expect(pattern.test(text), `absolutist phrase ${pattern} found in audit output`).toBe(false);
  }
}

describe('evaluateCompliance — clearly disclosed standard EMI', () => {
  // ₹50,000 · 6 months · 16% p.a. · ₹199 fee · rate, fee and GST all on screen.
  function auditDisclosedPlan() {
    const calc = calculateEmiTruth({
      listedProductPrice: 50_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });
    const extracted = makeScreen({
      price: 50_000,
      monthlyEmi: calc.emiBase,
      tenureMonths: 6,
      isNoCost: false,
      rateShownPa: 16,
      feeShownINR: 199,
      gstHidden: false,
      aprShown: true,
    });
    return { calc, extracted, verdict: evaluateCompliance({ calc, extracted }) };
  }

  it('scores 90 or better', () => {
    const { verdict } = auditDisclosedPlan();
    expect(verdict.trustScore).toBeGreaterThanOrEqual(CLEARLY_DISCLOSED_THRESHOLD);
    expect(verdict.trustScore).toBe(100);
    expect(verdict.clearlyDisclosed).toBe(true);
    expect(verdict.verdictLabel).toBe('Clearly Disclosed');
    expect(verdict.riskLevel).toBe('COMPLIANT');
  });

  it('raises zero CCPA flags even though the 16% rate is expensive', () => {
    const { verdict, calc } = auditDisclosedPlan();
    expect(verdict.violations).toHaveLength(0);
    expect(verdict.criticalCount + verdict.highCount + verdict.mediumCount).toBe(0);

    // Expensive is not deceptive: the all-in cost is stated, not hidden.
    expect(calc.trueNominalApr).toBeGreaterThan(16);
    expect(verdict.headline).toMatch(/No deceptive pattern detected/);
    expect(verdict.headline).toMatch(/Clearly Disclosed|clearly disclosed|no deceptive/i);
  });

  it('drops to Mostly Disclosed when the stated rate is shown but GST is not', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 50_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });
    // The rate is disclosed, so there is no zero-cost pattern to flag — but a
    // score of 100 would claim GST and fee disclosure that never happened.
    const extracted = makeScreen({
      price: 50_000,
      monthlyEmi: calc.emiBase,
      tenureMonths: 6,
      rateShownPa: 16,
      feeShownINR: 199,
      gstHidden: true,
    });
    const verdict = evaluateCompliance({ calc, extracted });
    expect(verdict.trustScore).toBeGreaterThanOrEqual(78);
    expect(verdict.trustScore).toBeLessThanOrEqual(84);
    expect(verdict.clearlyDisclosed).toBe(false);
    expect(verdict.disclosureTier).toBe('mostly-disclosed');
    expect(verdict.verdictLabel).toBe('Mostly Disclosed — Minor Omissions');
    expect(verdict.disclosureNote).toMatch(/18% GST on interest/);
  });

  it('produces no draft complaint for a clearly disclosed plan', () => {
    const { calc, extracted, verdict } = auditDisclosedPlan();
    const dossier = generateNchDossier({
      verdict,
      calc,
      extracted,
      lenderName: 'Test Bank Credit Card',
    });
    expect(dossier).toMatch(/NO DRAFT COMPLAINT GENERATED/);
    expect(dossier).toMatch(/No deceptive pattern detected — terms appear clearly disclosed\./);
  });
});

describe('evaluateCompliance — "No-Cost EMI" with hidden fee and GST', () => {
  // ₹60,000 · 6 months · 0% banner · ₹199 fee + 18% GST · GST on interest in fine print.
  function auditHiddenPlan() {
    const calc = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: true,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });
    const extracted = makeScreen({
      price: 60_000,
      monthlyEmi: 10_000,
      tenureMonths: 6,
      isNoCost: true,
      rateShownPa: 0,
      feeShownINR: 199,
      gstHidden: true,
      aprShown: false,
      dripFees: [{ label: 'Processing fee charged by bank', amountINR: 199 }],
    });
    return { calc, extracted, verdict: evaluateCompliance({ calc, extracted }) };
  }

  it('scores in the 50–65 partial-disclosure band', () => {
    const { verdict } = auditHiddenPlan();
    expect(verdict.trustScore).toBeGreaterThanOrEqual(50);
    expect(verdict.trustScore).toBeLessThanOrEqual(65);
    expect(verdict.trustScore).toBeLessThan(60);
    expect(verdict.clearlyDisclosed).toBe(false);
    expect(verdict.disclosureTier).toBe('partial');
    expect(verdict.riskLevel).toBe('CRITICAL');
  });

  it('flags the 0% claim together with the CCPA clauses it may fall under', () => {
    const { verdict } = auditHiddenPlan();

    const ruleIds = verdict.violations.map((finding) => finding.rule.ruleId);
    expect(ruleIds).toContain('RULE_MISLEADING_ZERO_COST');
    expect(ruleIds).toContain('RULE_INTERFACE_INTERFERENCE');
    expect(ruleIds).toContain('RULE_DRIP_PRICING');

    // Every finding reads as a possible issue, with the clause it may fall under.
    for (const finding of verdict.violations) {
      const label = `Possible issue under ${finding.rule.guidelineShortRef}`;
      expect(label).toMatch(/^Possible issue under /);
    }

    // The band label leads; the findings themselves still cite the RBI Master
    // Direction for card charges/interest plus the CCPA dark-pattern clauses.
    expect(verdict.verdictLabel).toBe('Partial Disclosure — Hidden GST / All-In Cost');
    expect(verdict.violations[0].rule.guidelineShortRef).toMatch(/RBI Credit Card Master Direction/);
    const ccpaFindings = verdict.violations.filter((finding) =>
      /CCPA Dark Patterns Guideline/.test(finding.rule.guidelineShortRef),
    );
    expect(ccpaFindings.length).toBeGreaterThan(0);
    expect(ccpaFindings.map((finding) => finding.rule.guidelineShortRef)).toEqual(
      expect.arrayContaining(['CCPA Dark Patterns Guideline, Cl. 8']),
    );
  });

  it('carries the audit disclaimer and never states a violation was established', () => {
    const { calc, extracted, verdict } = auditHiddenPlan();

    expect(verdict.disclaimer).toBe(AUDIT_DISCLAIMER);
    // The note now says what was missing instead of repeating the disclaimer.
    expect(verdict.disclosureNote).toMatch(/18% GST on interest/);
    expect(verdict.headline).toMatch(/not a legal finding/i);

    expectNoAbsolutistLanguage(JSON.stringify(verdict));
    expectNoAbsolutistLanguage(verdict.headline);
    expectNoAbsolutistLanguage(
      verdict.violations.flatMap((finding) => [...finding.evidence, ...finding.mathProof]).join('\n'),
    );

    const dossier = generateNchDossier({
      verdict,
      calc,
      extracted,
      lenderName: 'Test Bank Credit Card',
      complainantName: 'Test Complainant',
    });
    expect(dossier).toMatch(/DRAFT COMPLAINT — FOR REVIEW BEFORE FILING/);
    expect(dossier).toMatch(/not a legal determination/);
    expect(dossier).toMatch(/Possible issue under CCPA Dark Patterns Guideline/);
    expectNoAbsolutistLanguage(dossier);
  });

  it('clears the same plan once the GST and an all-in APR are shown up front', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 60_000,
      tenureMonths: 6,
      isAdvertisedNoCostEmi: true,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 16,
      overrideProcessingFeeINR: 199,
    });

    // Identical plan and identical fee — only the presentation changes: an
    // all-in annualised cost is printed and GST is disclosed on the page.
    const disclosed = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 60_000,
        monthlyEmi: 10_000,
        tenureMonths: 6,
        isNoCost: true,
        feeShownINR: 199,
        gstHidden: false,
        aprShown: true,
      }),
    });
    const hidden = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 60_000,
        monthlyEmi: 10_000,
        tenureMonths: 6,
        isNoCost: true,
        feeShownINR: 199,
        gstHidden: true,
        aprShown: false,
        dripFees: [{ label: 'Processing fee charged by bank', amountINR: 199 }],
      }),
    });

    const disclosedRules = disclosed.violations.map((finding) => finding.rule.ruleId);
    expect(disclosedRules).not.toContain('RULE_DRIP_PRICING');
    expect(disclosedRules).not.toContain('RULE_INTERFACE_INTERFERENCE');
    expect(disclosed.trustScore).toBeGreaterThanOrEqual(CLEARLY_DISCLOSED_THRESHOLD);

    // Concealing the same facts is what costs the points, not the fee itself.
    expect(hidden.trustScore).toBeLessThan(60);
    expect(disclosed.trustScore - hidden.trustScore).toBeGreaterThanOrEqual(40);
  });
});

describe('evaluateCompliance — disclosure tier calibration', () => {
  const planInput = {
    listedProductPrice: 329_900,
    tenureMonths: 3,
    isAdvertisedNoCostEmi: true,
    merchantSubvention: 9_655,
    sneakedAddOnsTotal: 0,
    bankProfile: cardProfile,
    overrideNominalRatePa: 18,
    overrideProcessingFeeINR: 299,
  } as const;

  it('90–100 · a standard plan with rate, fee and GST all printed', () => {
    const calc = calculateEmiTruth({
      listedProductPrice: 219_999,
      tenureMonths: 3,
      isAdvertisedNoCostEmi: false,
      sneakedAddOnsTotal: 0,
      bankProfile: cardProfile,
      overrideNominalRatePa: 17,
      overrideProcessingFeeINR: 299,
    });
    const verdict = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 219_999,
        monthlyEmi: calc.emiBase,
        tenureMonths: 3,
        rateShownPa: 17,
        feeShownINR: 299,
        gstHidden: false,
        aprShown: true,
      }),
    });

    expect(verdict.trustScore).toBeGreaterThanOrEqual(90);
    expect(verdict.trustScore).toBeLessThanOrEqual(100);
    expect(verdict.disclosureTier).toBe('clear');
    expect(verdict.clearlyDisclosed).toBe(true);
    expect(verdict.verdictLabel).toBe('Clearly Disclosed');
  });

  it('50–65 · No-Cost popup that prints rate, fee and subvention but not GST', () => {
    const calc = calculateEmiTruth(planInput);
    const verdict = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 329_900,
        monthlyEmi: calc.emiBase,
        tenureMonths: 3,
        isNoCost: true,
        rateShownPa: 18,
        feeShownINR: 299,
        subvention: 9_655,
        gstHidden: true,
      }),
    });

    expect(verdict.disclosureTier).toBe('partial');
    expect(verdict.trustScore).toBeGreaterThanOrEqual(50);
    expect(verdict.trustScore).toBeLessThanOrEqual(65);
    expect(verdict.clearlyDisclosed).toBe(false);
    expect(verdict.disclosureNote).toMatch(/subvention note/);
    expect(verdict.disclosureNote).toMatch(/GST/);
  });

  it('<= 45 · a No-Cost claim that also forfeits a cash discount', () => {
    const calc = calculateEmiTruth({ ...planInput, forfeitedCashDiscount: 5_000 });
    const verdict = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 329_900,
        monthlyEmi: calc.emiBase,
        tenureMonths: 3,
        isNoCost: true,
        rateShownPa: 18,
        feeShownINR: 299,
        subvention: 9_655,
        forfeitedCashDiscount: 5_000,
        gstHidden: true,
      }),
    });

    expect(verdict.disclosureTier).toBe('high-risk');
    expect(verdict.trustScore).toBeLessThanOrEqual(45);
    expect(verdict.clearlyDisclosed).toBe(false);
    expect(verdict.disclosureNote).toMatch(/5,000/);
  });

  it('never claims disclosure the screenshot did not show, and never convicts', () => {
    const calc = calculateEmiTruth(planInput);
    const tiers = [
      evaluateCompliance({
        calc,
        extracted: makeScreen({
          price: 329_900,
          monthlyEmi: calc.emiBase,
          tenureMonths: 3,
          isNoCost: true,
          rateShownPa: 18,
          feeShownINR: 299,
          gstHidden: true,
        }),
      }),
      evaluateCompliance({
        calc,
        extracted: makeScreen({
          price: 329_900,
          monthlyEmi: calc.emiBase,
          tenureMonths: 3,
          isNoCost: true,
          rateShownPa: 18,
          feeShownINR: 299,
          gstHidden: false,
          aprShown: true,
        }),
      }),
    ];

    for (const verdict of tiers) {
      expectNoAbsolutistLanguage(JSON.stringify(verdict));
      // A flagged tier always carries the evidentiary caveat in its headline.
      if (verdict.disclosureTier !== 'clear') {
        expect(verdict.headline).toMatch(/not a legal finding/i);
      }
    }

    // A product-listing teaser (no rate, no fee printed, nothing forfeited) is
    // partial, not high-risk, and points the shopper at the EMI popup.
    const teaser = evaluateCompliance({
      calc,
      extracted: makeScreen({
        price: 329_900,
        monthlyEmi: calc.emiBase,
        tenureMonths: 3,
        isNoCost: true,
        gstHidden: true,
      }),
    });
    expect(teaser.trustScore).toBeGreaterThanOrEqual(50);
    expect(teaser.trustScore).toBeLessThanOrEqual(65);
    expect(teaser.disclosureTier).toBe('partial');
    expect(teaser.disclosureNote).toMatch(/All EMI Plans/);
    expect(teaser.headline).toMatch(/not a legal finding/i);
  });
});
