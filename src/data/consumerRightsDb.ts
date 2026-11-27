/**
 * CheckMate — Module 3
 * Consumer Disclosure & Fair-Presentation Database
 *
 * A structured, programmatic encoding of the Indian rules that govern how an
 * EMI offer has to be presented to a shopper:
 *
 *  - The Consumer Protection Act, 2019 (misleading advertisement, unfair trade practice)
 *  - The CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023
 *    (Annexure 1 clauses: false urgency, basket sneaking, confirm shaming,
 *     interface interference, drip pricing)
 *  - RBI Master Direction on Credit Card and Debit Card — Issuance and Conduct
 *    (upfront disclosure of charges, interest and the all-in cost of credit).
 *    Credit-card receivables are expressly outside the RBI KFS-for-retail-loans
 *    circular (Clause 10), so card EMIs are judged against the Master Direction
 *    read with the CCPA Guidelines.
 *  - The GST law basis for 18% GST on the interest component of card EMIs
 *
 * A rule describes a pattern worth flagging and the clause it may fall under.
 * Nothing here is a finding of liability: the judge only reports what the page
 * shows, and every output is labelled as an automated audit signal.
 *
 * Every rule carries a machine-readable triggerConditionCode consumed by
 * src/lib/complianceJudge.ts, so legal reasoning stays data-driven: adding a rule
 * here is enough to make the judge enforce it.
 */

export type ViolationSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM';

export interface ConsumerProtectionRule {
  ruleId: string;
  title: string;
  statuteName: string;
  sectionOrClause: string;
  /** Short pointer used in badges and headlines, e.g. "CCPA Dark Patterns Guideline, Cl. 8". */
  guidelineShortRef: string;
  severity: ViolationSeverity;
  legalDefinition: string;
  forbiddenPromotionPattern: string;
  triggerConditionCode: string;
  consumerRemedy: string;
}

/** Trigger codes evaluated by complianceJudge.ts — never hard-code strings elsewhere. */
export const RULE_TRIGGER_CODES = {
  ZERO_COST_WITHOUT_APR:
    'isAdvertisedNoCostEmi === true && trueNominalApr > 1.0 && hiddenExtraCostOverCash > 0 && !explicitAprShownOnScreen',
  DRIP_PRICING: 'dripFeesFound.length > 0 (charges surfaced only at the checkout step)',
  BASKET_SNEAKING: 'preTickedAddonsFound.length > 0',
  INTERFACE_INTERFERENCE: 'isAdvertisedNoCostEmi === true && isGstAndAprHiddenInFinePrint === true',
  FALSE_URGENCY: 'hasFalseUrgencyTimer === true',
  CONFIRM_SHAMING: 'hasConfirmShaming === true',
} as const;

export const CONSUMER_PROTECTION_RULES: ConsumerProtectionRule[] = [
  {
    ruleId: 'RULE_MISLEADING_ZERO_COST',
    title: 'No-Cost / 0% Interest framing with a real non-zero cost and no all-in disclosure',
    statuteName:
      'RBI Master Direction on Credit Card and Debit Card — Issuance and Conduct (Upfront Disclosure of Charges & Interest) & CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023',
    sectionOrClause:
      'RBI Master Direction — Credit Card and Debit Card (Issuance and Conduct): upfront disclosure of all charges, the interest rate and the all-in cost; CCPA Dark Patterns Guidelines, 2023, Annexure 1, Clause 6 (Interface Interference); CPA 2019 Section 2(28) read with Section 2(47)',
    guidelineShortRef: 'RBI Credit Card Master Direction & CCPA Dark Patterns Guidelines, 2023',
    severity: 'CRITICAL',
    legalDefinition:
      'An offer may be treated as misleading when it creates a false impression of the cost of credit. A scheme marketed as "No-Cost" or "0% interest" while the consumer unavoidably pays processing fees, 18% GST on the fee and 18% GST on every month\'s interest has a true all-in annualised cost strictly greater than zero. The RBI Master Direction on Credit Card and Debit Card (Issuance and Conduct) requires a card issuer to disclose the rate of interest and all other charges up front, before the EMI is converted; the CCPA Guidelines separately require that the 0% claim not obscure that cost. Credit-card EMIs are outside the KFS-for-retail-loans circular (Clause 10 exemption for credit card receivables).',
    forbiddenPromotionPattern:
      'Headline copy of "No-Cost EMI" or "0% Interest", an EMI table showing only the monthly instalment, and no all-inclusive annualised cost figure (fees + GST + monthly GST on interest included) anywhere on the listing, EMI pop-up or checkout page. A plainly disclosed interest-bearing EMI does not match this pattern, however high its rate.',
    triggerConditionCode: RULE_TRIGGER_CODES.ZERO_COST_WITHOUT_APR,
    consumerRemedy:
      'Written request to the platform and lender for a breakdown of the all-in cost and, where the charge was not disclosed before purchase, a refund of it. If the response is unsatisfactory, the consumer may file a complaint for misleading advertisement or unfair trade practice under Section 2(28) and Section 2(47) CPA 2019 before the District Consumer Disputes Redressal Commission, and may write to RBI and CCPA. Whether the disclosure falls short is for that forum to decide.',
  },
  {
    ruleId: 'RULE_DRIP_PRICING',
    title: 'Drip pricing — mandatory charges revealed only at checkout',
    statuteName:
      'CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023 — Annexure 1, Clause 8 (Drip Pricing)',
    sectionOrClause:
      'Annexure 1, Clause 8 (Drip Pricing) & Section 2(47) CPA 2019 — unfair trade practice',
    guidelineShortRef: 'CCPA Dark Patterns Guideline, Cl. 8',
    severity: 'HIGH',
    legalDefinition:
      'Drip pricing is a dark pattern where a price is initially shown without unavoidable charges and the total is revealed only incrementally as the consumer proceeds, or only in the payment statement, so the real price is never compared like-for-like with the advertised price.',
    forbiddenPromotionPattern:
      'Product page or EMI banner quotes an EMI / price that excludes mandatory platform convenience fees, packaging fees, card processing fees, e-mandate registration charges or payment-gateway fees, which then surface for the first time on the final checkout screen or the credit-card statement. A fee stated alongside the advertised price is disclosure, not drip pricing.',
    triggerConditionCode: RULE_TRIGGER_CODES.DRIP_PRICING,
    consumerRemedy:
      'Ask for a full refund of charges that were not shown before checkout and for an all-inclusive price at the listing stage. The charge can be reported to the platform\'s Grievance Officer (48-hour acknowledgement under the E-Commerce Rules, 2020) and, if unresolved, to the CCPA as a possible drip-pricing pattern under the 2023 Guidelines.',
  },
  {
    ruleId: 'RULE_BASKET_SNEAKING',
    title: 'Basket sneaking — pre-ticked protection plans, insurance or warranty',
    statuteName:
      'CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023 — Annexure 1, Clause 2 (Basket Sneaking)',
    sectionOrClause: 'Annexure 1, Clause 2 (Basket Sneaking)',
    guidelineShortRef: 'CCPA Dark Patterns Guideline, Cl. 2',
    severity: 'HIGH',
    legalDefinition:
      'Basket sneaking is the inclusion of additional paid items, services, donations or add-ons in a cart or EMI plan without the explicit informed consent of the user, typically through pre-ticked checkboxes, bundled insurance or silently applied plans.',
    forbiddenPromotionPattern:
      'Extended warranty, device protection, credit shield, travel insurance or donation amounts pre-selected (pre-ticked) in the EMI/cart summary, with the opt-out buried or worded to shame the user.',
    triggerConditionCode: RULE_TRIGGER_CODES.BASKET_SNEAKING,
    consumerRemedy:
      'Ask for immediate removal and refund of every pre-selected item as a charge that was not affirmatively chosen, in writing to the platform, with escalation to the card issuer as a disputed charge and, if unresolved, to the CCPA. Consent obtained without an affirmative action is a disclosure problem the platform should correct.',
  },
  {
    ruleId: 'RULE_INTERFACE_INTERFERENCE',
    title: 'Interface interference — 0% claim in bold, GST and all-in cost in fine print',
    statuteName:
      'CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023 — Annexure 1, Clause 6 (Interface Interference)',
    sectionOrClause: 'Annexure 1, Clause 6 (Interface Interference)',
    guidelineShortRef: 'CCPA Dark Patterns Guideline, Cl. 6',
    severity: 'HIGH',
    legalDefinition:
      'Interface interference manipulates the presentation of information — through prominence, colour contrast, hidden expansion, or low-visibility fine print — to prevent the user from making a free and informed choice.',
    forbiddenPromotionPattern:
      '"₹0 Interest / No Cost EMI" rendered in bold high-contrast type while the 18% GST on the monthly interest component, the processing-fee GST and the all-inclusive cost are buried in collapsed tooltips, low-contrast footnotes, asterisked disclaimers or a separate terms page. A stated interest rate presented next to its fee and GST is not this pattern.',
    triggerConditionCode: RULE_TRIGGER_CODES.INTERFACE_INTERFERENCE,
    consumerRemedy:
      'Ask the platform to present the all-in cost, the GST treatment and the annualised rate with prominence at least equal to the "0%" claim, and report the presentation to the CCPA as a possible interface-interference pattern under the 2023 Guidelines.',
  },
  {
    ruleId: 'RULE_FALSE_URGENCY',
    title: 'False urgency or scarcity pressure on an EMI offer',
    statuteName:
      'CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023 — Annexure 1, Clause 1 (False Urgency)',
    sectionOrClause: 'Annexure 1, Clause 1 (False Urgency)',
    guidelineShortRef: 'CCPA Dark Patterns Guideline, Cl. 1',
    severity: 'MEDIUM',
    legalDefinition:
      'False urgency is the use of countdown timers, "deal ends in", artificial scarcity warnings or unverified low-stock claims to create a false sense of urgency so the consumer skips reading the fine print of an offer.',
    forbiddenPromotionPattern:
      'A descending timer ("Deal ends in 04:12"), "Only 1 left at this EMI", or a "price rising soon" badge positioned next to the EMI call-to-action, pressuring the consumer past the EMI terms and the add-on opt-outs.',
    triggerConditionCode: RULE_TRIGGER_CODES.FALSE_URGENCY,
    consumerRemedy:
      'Note the timer with timestamps and report the pattern to the CCPA. Where the offer was in fact unrestricted, the same conduct may also be examined as a misleading presentation under Section 2(28) CPA 2019.',
  },
  {
    ruleId: 'RULE_CONFIRM_SHAMING',
    title: 'Confirm shaming on the EMI opt-out button',
    statuteName:
      'CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023 — Annexure 1, Clause 3 (Confirm Shaming)',
    sectionOrClause: 'Annexure 1, Clause 3 (Confirm Shaming)',
    guidelineShortRef: 'CCPA Dark Patterns Guideline, Cl. 3',
    severity: 'MEDIUM',
    legalDefinition:
      'Confirm shaming uses guilt, fear, ridicule or societal pressure in the wording of a decline/opt-out action so that the user is emotionally coerced into accepting an add-on or an offer they did not want.',
    forbiddenPromotionPattern:
      'Opt-out copy such as "No, I prefer to risk my ₹70,000 phone without protection", "No thanks, I don\'t want to save money" or "Skip and pay more later", instead of a neutral "No, continue without protection".',
    triggerConditionCode: RULE_TRIGGER_CODES.CONFIRM_SHAMING,
    consumerRemedy:
      'Ask for the coercive copy to be replaced with neutral opt-out language and report the pattern to the CCPA under the 2023 Guidelines; treat any resulting add-on charge as one to be reversed or refunded.',
  },
];

export function getRuleById(ruleId: string): ConsumerProtectionRule | undefined {
  return CONSUMER_PROTECTION_RULES.find((rule) => rule.ruleId === ruleId);
}

export function getRulesBySeverity(severity: ViolationSeverity): ConsumerProtectionRule[] {
  return CONSUMER_PROTECTION_RULES.filter((rule) => rule.severity === severity);
}

export const SEVERITY_LABELS: Record<ViolationSeverity, string> = {
  CRITICAL: 'Critical — possible undisclosed cost under a 0% claim',
  HIGH: 'High — possible CCPA dark-pattern issue',
  MEDIUM: 'Medium — possible interface issue',
};

/**
 * Severity ranking used for sorting findings. Score deductions live in
 * complianceJudge.ts (TRUST_DEDUCTIONS) because they are calibrated against
 * observed patterns, not against severity alone.
 */
export const SEVERITY_WEIGHT: Record<ViolationSeverity, number> = {
  CRITICAL: 45,
  HIGH: 25,
  MEDIUM: 12,
};

/** Redressal channels referenced by the generated draft complaint. */
export const REDRESSAL_CHANNELS = {
  nationalHelpline: 'National Consumer Helpline (NCH) — dial 1915 or file at consumerhelpline.gov.in',
  ccpa: 'Central Consumer Protection Authority (CCPA) — dark patterns and misleading advertisements',
  rbi: 'Reserve Bank of India — Consumer Education & Protection Department (credit-card charges and interest disclosure under the Master Direction on Credit Card and Debit Card)',
} as const;
