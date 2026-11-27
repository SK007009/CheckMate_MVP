/**
 * CheckMate — Module 5
 * Serverless Vision pipeline.
 *
 * The screenshot is compressed in the browser to a max-1280px-wide JPEG and
 * posted to `/api/scan`, the Express route in `server/visionScan.js`, which
 * reads it with a vision LLM: Qwen 3.8 27B on Groq first, Gemini 3.5
 * Flash-Lite as the automatic fallback. No model key ever reaches the browser —
 * both live in the deployment environment (`GROQ_API_KEY`, `GEMINI_API_KEY`).
 *
 * The model only *extracts*. EMI, GST and APR arithmetic always comes from the
 * deterministic engine in `src/lib/emiMathEngine.ts`.
 */

export interface ExtractedEmiOption {
  bankOrLenderName: string;
  /** The row as printed, e.g. "3 months No-Cost EMI". */
  planLabel?: string;
  tenureMonths: number;
  monthlyEmiShownINR: number;
  isMarkedNoCost: boolean;
  /** Merchant-funded EMI interest offset printed on the page (subvention). */
  upfrontInterestDiscountShownINR?: number;
  /** Full-swipe / cash instant discount the page says EMI does not get. */
  forfeitedCashDiscountShownINR?: number;
  nominalInterestRateShownPa?: number;
  processingFeeShownINR?: number;
}

export interface DetectedUiViolations {
  dripFeesFound: Array<{ label: string; amountINR: number }>;
  preTickedAddonsFound: Array<{ label: string; amountINR: number }>;
  hasFalseUrgencyTimer: boolean;
  urgencyTextFound?: string;
  hasConfirmShaming: boolean;
  confirmShamingTextFound?: string;
  isGstAndAprHiddenInFinePrint: boolean;
  explicitAprShownOnScreen: boolean;
}

/** A lender row from an EMI list, even when no price/instalment accompanies it. */
export interface DetectedLenderFee {
  lenderName: string;
  processingFeeINR?: number;
  /** Rates printed in that lender's expanded tenure table. */
  ratesShownPa: number[];
  tenuresShown: number[];
}

export interface ExtractedScreenshotData {
  productName: string;
  platformName: string;
  listedProductPriceINR: number;
  emiOptionsShown: ExtractedEmiOption[];
  /** Every lender row read from the page's EMI list, with its own bank fee. */
  detectedLenderFees?: DetectedLenderFee[];
  /**
   * True when the screenshot visibly checked or expanded one row. False means
   * the app defaulted to the first/shortest tenure and should say so.
   */
  hasExplicitPlanSelection?: boolean;
  detectedUiViolations: DetectedUiViolations;
  rawFinePrintTextExtracted: string[];
  scannerEngineUsed?: string;
  /** 0–1: how confident the vision model was in the numbers it read. */
  extractionConfidence?: number;
  /** The model's own notes on fine print, urgency copy and inferred facts. */
  rawNotes?: string;
}

/** One row of a multi-tenure EMI table (3M/6M/9M/12M/18M/24M). */
export interface DetectedPlanRow {
  /** The row as printed, e.g. "3 months No-Cost EMI". */
  label?: string;
  /** That row's own bank/card, when the row names one. */
  lenderName?: string | null;
  tenureMonths: number;
  emiAmount: number;
  advertisedRatePercent: number;
  isNoCostEmi: boolean;
  /** That row's EMI-only interest discount. */
  merchantSubvention?: number;
  /** True only for the plan the checkout has selected or expanded. */
  isSelected?: boolean;
}

/** The exact flat object `/api/scan` asks the vision model for. */
export interface VisionExtraction {
  merchant: string;
  /** Bank or card issuing the plan; null when the page names no lender. */
  lenderName?: string | null;
  productPrice: number;
  emiAmount: number;
  tenureMonths: number;
  advertisedRatePercent: number;
  processingFee: number;
  /** No-Cost EMI interest discount the seller absorbs (the subvention column). */
  merchantSubvention?: number;
  /** A full-payment instant discount explicitly unavailable on EMI. */
  forfeitedCashDiscount?: number;
  instantDiscountLost: number;
  isNoCostEmi: boolean;
  disclosedGstMentioned: boolean;
  confidence: number;
  rawNotes: string;
  /** Present when the screenshot listed several tenures. */
  allDetectedPlans?: DetectedPlanRow[];
}

export interface ScanAttempt {
  provider: string;
  status: number;
  message: string;
}

export interface ScanApiResponse {
  ok: boolean;
  provider?: 'groq' | 'gemini';
  model?: string;
  fallback?: boolean;
  data?: VisionExtraction;
  error?: string;
  attempts?: ScanAttempt[];
}

export interface DemoPreset {
  id: string;
  title: string;
  subtitle: string;
  /** What this preset is designed to expose. */
  reveals: string[];
  /** Real, anonymised checkout screenshot served from `/public/samples`. */
  sampleImageSrc: string;
  /** Real Vision output for that image, cached so demos work offline. */
  cachedExtraction: VisionExtraction;
  /** Lender used when the user clicks this preset. */
  recommendedLenderKeyword: string;
  sneakedAddOnsTotal: number;
}

export const VISION_ENGINE_LABEL =
  'Vision LLM (Qwen 3.8 27B on Groq → Gemini 3.5 Flash-Lite fallback)';
export const CACHED_VISION_LABEL = 'Cached Vision extraction (Qwen 3.8 27B, stored)';

const SCAN_ENDPOINT = '/api/scan';
/** Longer screenshots cost tokens without adding legibility. */
const MAX_VISION_WIDTH = 1280;
const JPEG_QUALITY = 0.8;

export interface CompressedScreenshot {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  bytes: number;
}

/* -------------------------------------------------------------------------- */
/* CLIENT-SIDE COMPRESSION                                                    */
/* -------------------------------------------------------------------------- */

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // HEIC and some exotic formats cannot be decoded this way; try <img>.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error('This image could not be decoded. Try a PNG or JPEG screenshot.'));
      element.src = objectUrl;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Rewrites the screenshot as a JPEG no wider than 1280px. A full phone
 * screenshot drops from ~2 MB PNG to well under 200 KB, which is the difference
 * between a fast vision call and a timeout.
 */
export async function compressScreenshotForVision(file: File): Promise<CompressedScreenshot> {
  const decoded = await decodeImage(file);
  try {
    if (!decoded.width || !decoded.height) {
      throw new Error('That image has no readable dimensions.');
    }
    const scale = Math.min(1, MAX_VISION_WIDTH / decoded.width);
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image for scanning.');

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    // JPEG has no alpha channel; a white matte keeps transparent PNGs readable.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.source, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    return {
      dataUrl,
      base64,
      mimeType: 'image/jpeg',
      width,
      height,
      bytes: Math.round(base64.length * 0.75),
    };
  } finally {
    decoded.release();
  }
}

/* -------------------------------------------------------------------------- */
/* EXTRACTION → AUDIT SHAPE                                                   */
/* -------------------------------------------------------------------------- */

function describeEngine(response: ScanApiResponse): string {
  if (response.provider === 'gemini') {
    return `Gemini 3.5 Flash-Lite Vision${response.fallback ? ' (Groq fallback)' : ''}`;
  }
  return 'Qwen 3.8 27B Vision · Groq';
}

/**
 * Maps the flat extraction the vision model returns onto the audit model the
 * rest of the app prices. The page only prints one instalment, so one plan is
 * built; every field stays editable in the "Verify extracted values" form.
 */
export function extractionToScreenshotData(
  extraction: VisionExtraction,
  engineLabel: string = VISION_ENGINE_LABEL,
): ExtractedScreenshotData {
  const merchant = extraction.merchant?.trim() || 'Unknown merchant';
  const price = Math.max(0, Math.round(extraction.productPrice));
  const tenure = Math.max(0, Math.round(extraction.tenureMonths));
  const emi = Math.max(0, Math.round(extraction.emiAmount));
  const rate = Math.max(0, extraction.advertisedRatePercent);
  const fee = Math.max(0, Math.round(extraction.processingFee));
  const discount = Math.max(0, Math.round(extraction.instantDiscountLost));

  // The lender printed on the page — card name, plan header or fine print. The
  // audit resolves it against the lender database, with rawNotes as a fallback.
  const lenderName = extraction.lenderName?.trim() || 'Card EMI on this checkout';
  // The two discount columns are different money: the subvention offsets bank
  // interest for the merchant, the forfeited discount is what the shopper loses.
  const forfeitedShown = Math.max(0, Math.round(extraction.forfeitedCashDiscount ?? 0));
  const subventionShown = Math.max(
    0,
    Math.round(extraction.merchantSubvention ?? Math.max(0, discount - forfeitedShown)),
  );
  const discountShown = subventionShown > 0 ? subventionShown : undefined;
  const forfeitedDiscountShown = forfeitedShown > 0 ? forfeitedShown : undefined;
  const feeShown = fee > 0 ? fee : undefined;

  const toOption = (plan: DetectedPlanRow): ExtractedEmiOption => {
    // Each row carries its own lender and subvention; the page-level reading is
    // only the fallback for rows that print neither.
    const planLender = plan.lenderName?.trim() || lenderName;
    const planSubvention = Math.max(
      0,
      Math.round(plan.merchantSubvention ?? subventionShown),
    );
    return {
      bankOrLenderName: planLender,
      planLabel: plan.label?.trim() || undefined,
      tenureMonths: Math.max(0, Math.round(plan.tenureMonths)),
      monthlyEmiShownINR: Math.max(0, Math.round(plan.emiAmount)),
      isMarkedNoCost: Boolean(plan.isNoCostEmi),
      upfrontInterestDiscountShownINR: planSubvention > 0 ? planSubvention : undefined,
      forfeitedCashDiscountShownINR: forfeitedDiscountShown,
      nominalInterestRateShownPa:
        plan.advertisedRatePercent > 0 ? plan.advertisedRatePercent : undefined,
      processingFeeShownINR: feeShown,
    };
  };

  const detectedPlans = (extraction.allDetectedPlans ?? []).filter(
    (plan) => plan && plan.tenureMonths > 0 && plan.emiAmount > 0,
  );

  // A multi-tenure table (Razorpay / ModX style) becomes one selectable plan per
  // row, selected first; a single-plan page keeps the flat top-level reading.
  const emiOptionsShown: ExtractedEmiOption[] =
    detectedPlans.length > 1
      ? [...detectedPlans]
          .sort(
            (a, b) =>
              Number(Boolean(b.isSelected)) - Number(Boolean(a.isSelected)) ||
              a.tenureMonths - b.tenureMonths,
          )
          .map(toOption)
      : tenure > 0 && emi > 0
        ? [
            {
              bankOrLenderName: lenderName,
              tenureMonths: tenure,
              monthlyEmiShownINR: emi,
              isMarkedNoCost: extraction.isNoCostEmi,
              upfrontInterestDiscountShownINR: discountShown,
              forfeitedCashDiscountShownINR: forfeitedDiscountShown,
              // A printed rate of 0 on a "No-Cost" page is a claim, not a rate.
              nominalInterestRateShownPa: rate > 0 ? rate : undefined,
              processingFeeShownINR: feeShown,
            },
          ]
        : [];

  return {
    productName: `${merchant} checkout`,
    platformName: merchant,
    listedProductPriceINR: price,
    emiOptionsShown,
    detectedLenderFees: [],
    hasExplicitPlanSelection: detectedPlans.some((plan) => Boolean(plan.isSelected)),
    detectedUiViolations: {
      // A fee printed up front is disclosed, so it is priced by the engine
      // rather than double-counted as a drip charge.
      dripFeesFound: [],
      preTickedAddonsFound: [],
      hasFalseUrgencyTimer: false,
      hasConfirmShaming: false,
      isGstAndAprHiddenInFinePrint: !extraction.disclosedGstMentioned,
      explicitAprShownOnScreen: false,
    },
    rawFinePrintTextExtracted: extraction.rawNotes ? [extraction.rawNotes] : [],
    scannerEngineUsed: engineLabel,
    extractionConfidence: extraction.confidence,
    rawNotes: extraction.rawNotes,
  };
}

/* -------------------------------------------------------------------------- */
/* THE SCAN                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Compresses the screenshot, posts it to `/api/scan`, and maps the returned
 * extraction onto the audit model. Throws a user-facing message when no
 * provider could read the image.
 */
export async function scanCheckoutScreenshot(
  imageFile: File,
  onProgress?: (statusText: string) => void,
): Promise<ExtractedScreenshotData> {
  onProgress?.('Compressing the screenshot to a 1280px JPEG…');
  const image = await compressScreenshotForVision(imageFile);

  onProgress?.('Reading the screenshot with the vision model…');
  let response: Response;
  try {
    response = await fetch(SCAN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: image.base64, mimeType: image.mimeType }),
    });
  } catch (error) {
    // Technical context belongs in the console, never in shopper-facing copy.
    console.warn(
      '[CheckMate] /api/scan could not be reached. Start the server with `npm start` (Express serves /api/scan), or run `npm run dev` with the API on port 3000.',
      error,
    );
    throw new Error(
      "Live scanner couldn't be reached right now. Please try again in a moment, load a sample checkout, or enter the plan numbers manually.",
    );
  }

  const payload = (await response.json().catch(() => null)) as ScanApiResponse | null;

  if (!response.ok || !payload?.ok || !payload.data) {
    const attempts = payload?.attempts
      ?.map((attempt) => `${attempt.provider}${attempt.status ? ` HTTP ${attempt.status}` : ''}`)
      .join(' → ');
    const detail =
      payload?.error ??
      (response.status === 404
        ? 'The /api/scan endpoint is not available here.'
        : `The Vision endpoint returned HTTP ${response.status}.`);
    console.warn(
      `[CheckMate] Vision scan failed: ${detail}${attempts ? ` (tried: ${attempts})` : ''} Set GROQ_API_KEY (or GEMINI_API_KEY) in the deployment environment.`,
    );
    throw new Error(
      "Live scanner couldn't be reached right now. Please try again in a moment, load a sample checkout, or enter the plan numbers manually.",
    );
  }

  onProgress?.('Verifying the extracted values…');
  return extractionToScreenshotData(payload.data, describeEngine(payload));
}

/* -------------------------------------------------------------------------- */
/* SAMPLE CHECKOUTS                                                           */
/* -------------------------------------------------------------------------- */

export interface SampleLoadResult {
  extracted: ExtractedScreenshotData;
  previewUrl: string;
  engine: string;
}

async function fetchSampleImageFile(src: string): Promise<File> {
  const response = await fetch(src);
  if (!response.ok) {
    throw new Error(`Could not load the sample screenshot (${src}).`);
  }
  const blob = await response.blob();
  const name = src.split('/').pop() ?? 'sample.jpg';
  return new File([blob], name, { type: blob.type || 'image/jpeg' });
}

/**
 * Loads one of the bundled real checkout screenshots. `live: true` sends the
 * actual image through the same Vision endpoint an upload uses; otherwise the
 * stored Vision output is replayed instantly for offline demos.
 */
export async function loadSampleCheckout(
  preset: DemoPreset,
  options: { live: boolean; onProgress?: (statusText: string) => void },
): Promise<SampleLoadResult> {
  const { live, onProgress } = options;

  if (!live) {
    onProgress?.('Loading the cached Vision extraction…');
    return {
      extracted: extractionToScreenshotData(preset.cachedExtraction, CACHED_VISION_LABEL),
      previewUrl: preset.sampleImageSrc,
      engine: CACHED_VISION_LABEL,
    };
  }

  onProgress?.('Fetching the sample screenshot…');
  const file = await fetchSampleImageFile(preset.sampleImageSrc);
  const extracted = await scanCheckoutScreenshot(file, onProgress);
  return {
    extracted,
    previewUrl: preset.sampleImageSrc,
    engine: extracted.scannerEngineUsed ?? VISION_ENGINE_LABEL,
  };
}
