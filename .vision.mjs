import fs from 'node:fs';

const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const write = (f, original, text) =>
  fs.writeFileSync(f, original.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text);

function sub(text, from, to, label) {
  if (!text.includes(from)) throw new Error(`MISS ${label}: ${JSON.stringify(from.slice(0, 90))}`);
  return text.split(from).join(to);
}

function between(text, startMarker, endMarker, replacement, label) {
  const start = text.indexOf(startMarker);
  if (start === -1) throw new Error(`MISS start ${label}`);
  const end = text.indexOf(endMarker, start);
  if (end === -1) throw new Error(`MISS end ${label}`);
  return text.slice(0, start) + replacement + text.slice(end + endMarker.length);
}

/* ------------------------------- visionScan ------------------------------- */
{
  const file = 'server/visionScan.js';
  const original = fs.readFileSync(file, 'utf8');
  let t = read(file);

  t = sub(
    t,
    ' *   1. Groq  — meta-llama/llama-4-scout-17b-16e-instruct (OpenAI-compatible)',
    ' *   1. Groq  — qwen/qwen3.8-27b, reasoning disabled (OpenAI-compatible)',
    'header',
  );
  t = sub(
    t,
    "const GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';",
    "const GROQ_MODEL = 'qwen/qwen3.8-27b';",
    'groq model',
  );

  const prompt = `const EXTRACTION_PROMPT = \`You read screenshots of Indian online shopping checkout pages (product page, EMI options pop-up, or payment step) and return ONLY a JSON object with exactly these keys:
{
  "merchant": string,
  "lenderName": string | null,
  "productPrice": number,
  "emiAmount": number,
  "tenureMonths": number,
  "advertisedRatePercent": number,
  "processingFee": number,
  "merchantSubvention": number,
  "forfeitedCashDiscount": number,
  "isNoCostEmi": boolean,
  "disclosedGstMentioned": boolean,
  "confidence": number,
  "rawNotes": string,
  "allDetectedPlans": [{ "tenureMonths": number, "emiAmount": number, "advertisedRatePercent": number, "isNoCostEmi": boolean, "isSelected": boolean }]
}

Rules:
- merchant: the store, e.g. "Amazon", "Flipkart", "MakeMyTrip".
- lenderName: the bank or card issuing the EMI plan. Read it from the plan header, the card name or artwork, the selected tab, an "Other EMIs" row or the fine print — e.g. "Amazon Pay ICICI Credit Card", "Flipkart Axis Bank Credit Card", "ICICI Bank", "HDFC Bank", "SBI Credit Card". Use null when no lender is identifiable.
- productPrice: the price of the item being bought. Never the MRP/strikethrough, never the order total, never the sum of instalments.
- emiAmount: the monthly instalment of the selected plan, exactly as printed.
- tenureMonths: the number of instalments printed next to that instalment.
- advertisedRatePercent: the annual interest rate printed on the page (annualise a monthly rate by x12). Use 0 when the page advertises "No-Cost EMI / 0% interest". Use 0 when no rate is printed at all.
- processingFee: the EMI processing/booking/convenience fee printed for the plan, excluding GST. 0 when none is printed.
- merchantSubvention: in a No-Cost EMI table, the upfront "EMI interest discount" / subvention / instant discount on interest that the seller or lender absorbs to make the plan no-cost (e.g. 9655). This is a discount on interest only. 0 when absent.
- forfeitedCashDiscount: ONLY a separate instant discount available on full payment or cash that the page states is NOT available on EMI. NEVER put the EMI interest subvention here. 0 when absent.
- isNoCostEmi: true only when the selected plan is advertised as "No-Cost EMI", "0% interest", "zero interest" or "zero down payment".
- disclosedGstMentioned: true only when the page visibly discloses that 18% GST is charged on the interest and/or the fees and appears in the card statement.
- confidence: 0 to 1, how legible and unambiguous the numbers were.
- rawNotes: plain text, max 400 characters. One short clause per fact you had to infer, plus any fine print about GST, APR, fees, penalties, lender names or urgency/confirm-shaming copy.
- allDetectedPlans: whenever the page lists several tenures (3/6/9/12/18/24 months, Razorpay or ModX style tables), return one entry per tenure with its printed instalment and rate. Set isSelected true only for the plan the page has selected or expanded. Omit it (or return []) when the page shows a single plan. The top-level emiAmount, tenureMonths and advertisedRatePercent must repeat the selected plan, or the shortest standard tenure when none is selected.

Transcribe only what is printed. Never compute an EMI, an interest total or an APR. Return numbers only: no currency symbols, commas or percent signs. Use 0 for every absent value and null for an absent lender. Return a single JSON object and nothing else.\`;`;
  t = between(t, 'const EXTRACTION_PROMPT = `', 'nothing else.`;', prompt, 'prompt');

  const normalize = `function normalizeDetectedPlans(value) {
  if (!Array.isArray(value)) return [];
  const plans = [];
  const seen = new Set();
  for (const entry of value.slice(0, 24)) {
    if (!entry || typeof entry !== 'object') continue;
    const tenureMonths = Math.round(clamp(toNumber(entry.tenureMonths), 0, 60));
    if (!tenureMonths || seen.has(tenureMonths)) continue;
    seen.add(tenureMonths);
    plans.push({
      tenureMonths,
      emiAmount: Math.round(clamp(toNumber(entry.emiAmount), 0, 10000000)),
      advertisedRatePercent:
        Math.round(clamp(toNumber(entry.advertisedRatePercent), 0, 60) * 100) / 100,
      isNoCostEmi: toBoolean(entry.isNoCostEmi),
      isSelected: toBoolean(entry.isSelected),
    });
  }
  // Selected plan first, then shortest tenure: the order the UI prices in.
  return plans.sort(
    (a, b) => Number(b.isSelected) - Number(a.isSelected) || a.tenureMonths - b.tenureMonths,
  );
}

/** The exact shape the client consumes — never trusts the model's own keys. */
function normalizeExtraction(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const confidenceRaw = toNumber(source.confidence);
  const lenderName = toStringValue(source.lenderName, '').slice(0, 80);
  const merchantSubvention = Math.round(clamp(toNumber(source.merchantSubvention), 0, 10000000));
  const forfeitedCashDiscount = Math.round(
    clamp(toNumber(source.forfeitedCashDiscount), 0, 10000000),
  );

  return {
    merchant: toStringValue(source.merchant, 'Unknown merchant').slice(0, 80),
    // null, never the string "null" or an empty label: the client falls back to
    // scanning rawNotes for a lender it can match.
    lenderName: lenderName || null,
    productPrice: Math.round(clamp(toNumber(source.productPrice), 0, 10000000)),
    emiAmount: Math.round(clamp(toNumber(source.emiAmount), 0, 10000000)),
    tenureMonths: Math.round(clamp(toNumber(source.tenureMonths), 0, 60)),
    advertisedRatePercent: Math.round(clamp(toNumber(source.advertisedRatePercent), 0, 60) * 100) / 100,
    processingFee: Math.round(clamp(toNumber(source.processingFee), 0, 100000)),
    merchantSubvention,
    forfeitedCashDiscount,
    // Legacy combined field: the sum of the two split columns, so a client that
    // still reads only instantDiscountLost sees everything the page discounted.
    instantDiscountLost: Math.round(clamp(merchantSubvention + forfeitedCashDiscount, 0, 10000000)),
    isNoCostEmi: toBoolean(source.isNoCostEmi),
    disclosedGstMentioned: toBoolean(source.disclosedGstMentioned),
    confidence: Math.round(clamp(confidenceRaw > 1 ? confidenceRaw / 100 : confidenceRaw, 0, 1) * 100) / 100,
    rawNotes: toStringValue(source.rawNotes, '').slice(0, 600),
    allDetectedPlans: normalizeDetectedPlans(source.allDetectedPlans),
  };
}`;
  t = between(t, 'function normalizeExtraction(raw) {', '  };\n}', normalize, 'normalizer');

  t = sub(
    t,
    `class ProviderError extends Error {`,
    `/**
 * Provider name, HTTP status and one short reason — never a key, header or
 * request body. A failed Groq call is expected to fall through to Gemini, so
 * the log line has to be enough to diagnose the outage on its own.
 */
function logProviderFailure(provider, model, error,
