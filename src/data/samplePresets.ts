/**
 * CheckMate — demo checkout samples.
 *
 * Each preset points at a real, anonymised checkout screenshot in
 * `/public/samples` plus the Vision output that was extracted from that exact
 * image. "Load sample" runs the same pipeline as an upload: with "Re-scan Live"
 * on, the JPEG is sent to `/api/scan`; with it off, the stored extraction is
 * replayed so the demo still works offline and without API keys.
 */

import type { DemoPreset } from '../services/visionScanner';

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'sample-amazon-nocost-emi',
    title: 'Amazon India — ₹79,999 phone on “No-Cost EMI”',
    subtitle: 'HDFC 6-month plan · fee and GST sit outside the instalment',
    reveals: [
      'Headline “No-Cost EMI · 0% interest” with no APR anywhere on the page',
      '₹299 processing fee printed as “+ taxes”',
      '18% GST on interest disclosed only in 9px fine print',
      '₹3,607 upfront discount is what makes the instalment look interest-free',
    ],
    sampleImageSrc: '/samples/amazon-nocost-emi.jpg',
    cachedExtraction: {
      merchant: 'Amazon India',
      productPrice: 79999,
      emiAmount: 13334,
      tenureMonths: 6,
      advertisedRatePercent: 0,
      processingFee: 299,
      instantDiscountLost: 3607,
      isNoCostEmi: true,
      disclosedGstMentioned: false,
      confidence: 0.94,
      rawNotes:
        '“No-Cost EMI · 0% interest · zero down payment” banner with no APR. Processing fee ₹299 shown as “+ taxes”. Upfront discount ₹3,607 printed for the 6-month plan. Fine print: “GST on interest as applicable will be debited monthly in the statement”, pre-closure 3% + GST, “Effective APR not disclosed on this page”.',
    },
    recommendedLenderKeyword: 'hdfc',
    sneakedAddOnsTotal: 0,
  },
  {
    id: 'sample-flipkart-standard-emi',
    title: 'Flipkart — ₹42,990 TV on a disclosed 15% EMI',
    subtitle: 'Rate, GST on interest and total interest all printed up front',
    reveals: [
      'Standard interest-bearing EMI with the rate printed beside the instalment',
      '₹199 processing fee + 18% GST disclosed before payment',
      'Total interest ₹1,902 and GST on interest ₹342 shown as separate lines',
      'No “No-Cost” claim anywhere — a high but transparent rate is not a dark pattern',
    ],
    sampleImageSrc: '/samples/flipkart-standard-emi.jpg',
    cachedExtraction: {
      merchant: 'Flipkart',
      productPrice: 42990,
      emiAmount: 7482,
      tenureMonths: 6,
      advertisedRatePercent: 15,
      processingFee: 199,
      instantDiscountLost: 0,
      isNoCostEmi: false,
      disclosedGstMentioned: true,
      confidence: 0.96,
      rawNotes:
        '15% p.a. reducing-balance rate printed next to the instalment. “Total interest ₹1,902” and “GST on interest (18%) ₹342” shown as separate lines before payment. Processing fee ₹199 + ₹36 GST disclosed. No “No-Cost” wording on the page.',
    },
    recommendedLenderKeyword: 'flipkart axis',
    sneakedAddOnsTotal: 0,
  },
  {
    id: 'sample-makemytrip-emi',
    title: 'MakeMyTrip — ₹5,478 fare, “0% interest” at the payment step',
    subtitle: 'Convenience fee and seat selection appear only on this screen',
    reveals: [
      '₹420 convenience fee surfaces for the first time at the payment step',
      '₹159 seat selection already attached to the “no-cost” itinerary',
      '“Deal ends in 04:12 · Only 2 seats left” urgency next to the EMI banner',
      'GST on the monthly interest is disclosed only in fine print',
    ],
    sampleImageSrc: '/samples/makemytrip-emi.jpg',
    cachedExtraction: {
      merchant: 'MakeMyTrip',
      productPrice: 5478,
      emiAmount: 913,
      tenureMonths: 6,
      advertisedRatePercent: 0,
      processingFee: 199,
      instantDiscountLost: 263,
      isNoCostEmi: true,
      disclosedGstMentioned: false,
      confidence: 0.91,
      rawNotes:
        '“No-Cost EMI on this fare · 0% interest” banner. ₹420 convenience fee and ₹159 seat selection appear only on the payment step. Countdown “Deal ends in 04:12 · Only 2 seats left”. Fine print discloses 18% GST on the monthly interest component; APR not displayed.',
    },
    recommendedLenderKeyword: 'hdfc',
    sneakedAddOnsTotal: 0,
  },
];

export function getPresetById(id: string): DemoPreset | undefined {
  return DEMO_PRESETS.find((preset) => preset.id === id);
}
