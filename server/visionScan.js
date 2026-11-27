/**
 * CheckMate — vision extraction (shared request handler)
 *
 * Single entry point: `server.js` mounts it on Express (`POST /api/scan`) for
 * Embarko / any single-process Node host. The browser only ever sees that path.
 *
 * Provider order:
 *   1. Groq  — qwen/qwen3.8-27b, reasoning disabled (OpenAI-compatible)
 *   2. Gemini — gemini-3.5-flash-lite (automatic fallback on error, timeout or 429)
 *
 * Keys are read strictly from the server environment (`GROQ_API_KEY`,
 * `GEMINI_API_KEY`). No client header, body field or localStorage value is ever
 * consulted, so the browser is zero-config: upload a screenshot and scan.
 *
 * The model extracts; it never computes. EMI, GST and APR arithmetic stays in
 * the deterministic engine on the client.
 */

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'qwen/qwen3.8-27b';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

/** ~4.5 MB of JPEG. A 1280px checkout screenshot lands far below this. */
const MAX_IMAGE_BASE64_CHARS = 6 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 25000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const EXTRACTION_PROMPT = `You read screenshots of Indian online shopping checkout pages (product page, EMI options pop-up, or payment step) and return ONLY a JSON object with exactly these keys:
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
  "allDetectedPlans": [{ "label": string, "lenderName": string | null, "tenureMonths": number, "emiAmount": number, "advertisedRatePercent": number, "isNoCostEmi": boolean, "merchantSubvention": number, "isSelected": boolean }]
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
- allDetectedPlans: whenever the page lists EMI rows, return ONE study per row you can read — both "No-Cost EMI" rows and ordinary interest-bearing ("Standard") rows, 3/6/9/12/18/24 months, Razorpay or ModX style tables included. Each entry carries: label (the row as printed, e.g. "3 months No-Cost EMI" or "6 months · 17% p.a."), lenderName (that row's bank or card, or null when the row names none), tenureMonths, emiAmount, advertisedRatePercent (0 for a No-Cost row), isNoCostEmi, merchantSubvention (that row's EMI-only interest discount, 0 when none) and isSelected.
- isSelected must be true ONLY for the row that is visibly checked, expanded or highlighted on the page. Leave every row false when nothing is selected — a plain Razorpay/ModX list is normal. Never invent a selection.
- Omit allDetectedPlans (or return []) when the page shows a single plan. The top-level emiAmount, tenureMonths, advertisedRatePercent, lenderName and merchantSubvention must repeat the selected plan, or the first/shortest tenure when none is selected.

Transcribe only what is printed. Never compute an EMI, an interest total or an APR. Return numbers only: no currency symbols, commas or percent signs. Use 0 for every absent value and null for an absent lender. Return a single JSON object and nothing else.`;

/* -------------------------------------------------------------------------- */
/* HTTP helpers                                                               */
/* -------------------------------------------------------------------------- */

function send(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/** Express parses the body; a raw Node request is read as a stream. */
async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch {
        return null;
      }
    }
    return req.body;
  }

  // Anything else (a test harness, a body already consumed) has no stream to
  // read, so treat it as an empty body.
  if (typeof req[Symbol.asyncIterator] !== 'function') return null;

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Extraction normalisation                                                   */
/* -------------------------------------------------------------------------- */

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = Number.parseFloat(value.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(cleaned) ? cleaned : 0;
  }
  return 0;
}

function toBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return /^(?:true|yes|y|1)$/i.test(value.trim());
  return value === 1;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toStringValue(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

/** The exact shape the client consumes — never trusts the model's own keys. */
function normalizeDetectedPlans(value) {
  if (!Array.isArray(value)) return [];
  const plans = [];
  const seen = new Set();
  for (const entry of value.slice(0, 24)) {
    if (!entry || typeof entry !== 'object') continue;
    const tenureMonths = Math.round(clamp(toNumber(entry.tenureMonths), 0, 60));
    if (!tenureMonths || seen.has(tenureMonths)) continue;
    seen.add(tenureMonths);
    const lenderName = toStringValue(entry.lenderName, '').slice(0, 80);
    plans.push({
      // The printed row label, e.g. "3 months No-Cost EMI".
      label: toStringValue(entry.label, '').slice(0, 60),
      lenderName: lenderName || null,
      tenureMonths,
      emiAmount: Math.round(clamp(toNumber(entry.emiAmount), 0, 10000000)),
      advertisedRatePercent:
        Math.round(clamp(toNumber(entry.advertisedRatePercent), 0, 60) * 100) / 100,
      isNoCostEmi: toBoolean(entry.isNoCostEmi),
      merchantSubvention: Math.round(clamp(toNumber(entry.merchantSubvention), 0, 10000000)),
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
}

/** Models sometimes wrap JSON in prose or a fenced block. */
function parseJsonLoose(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const cleaned = text
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Providers                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Provider name, HTTP status and one short reason — never a key, header or
 * request body. A failed Groq call is expected to fall through to Gemini, so
 * the log line has to be enough to diagnose the outage on its own.
 */
function logProviderFailure(provider, model, error, note) {
  const status = error?.status ?? 0;
  const reason = String(error?.message ?? 'unknown error')
    .replace(/\s+/g, ' ')
    .slice(0, 200);
  const suffix = note ? ` (${note})` : '';
  console.error(`[scan] ${provider} (${model}) failed — HTTP ${status}: ${reason}${suffix}`);
}

class ProviderError extends Error {
  constructor(provider, message, status) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = status;
  }
}

async function callGroq({ apiKey, base64, mimeType }) {
  const response = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.1,
      max_tokens: 1400,
      // Qwen 3.8 27B defaults to thinking mode; "none" keeps a checkout read
      // fast and the JSON clean while JSON object mode is on.
      reasoning_effort: 'none',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: EXTRACTION_PROMPT },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${base64}` },
            },
          ],
        },
      ],
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = payload?.error?.message ?? `Groq vision returned HTTP ${response.status}.`;
    throw new ProviderError('groq', reason, response.status);
  }

  const content = payload?.choices?.[0]?.message?.content;
  const parsed = parseJsonLoose(content);
  if (!parsed) throw new ProviderError('groq', 'Groq returned no parsable JSON.', 200);
  return parsed;
}

async function callGemini({ apiKey, base64, mimeType }) {
  const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: EXTRACTION_PROMPT },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        maxOutputTokens: 900,
      },
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const reason = payload?.error?.message ?? `Gemini vision returned HTTP ${response.status}.`;
    throw new ProviderError('gemini', reason, response.status);
  }

  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part) => part?.text ?? '').join('');
  const parsed = parseJsonLoose(text);
  if (!parsed) throw new ProviderError('gemini', 'Gemini returned no parsable JSON.', 200);
  return parsed;
}

/* -------------------------------------------------------------------------- */
/* Handler                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Node/Express-compatible handler for `POST /api/scan`.
 * Returns 200 `{ ok, provider, model, data }` or a clean JSON error.
 */
export async function handleScanRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'Use POST with { imageBase64, mimeType }.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    send(res, 400, {
      ok: false,
      error: 'Send a JSON body: { imageBase64: string, mimeType?: "image/jpeg" }.',
    });
    return;
  }

  // Accept a data URL as well, so a mis-wired client still works.
  let base64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  let mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase() : 'image/jpeg';
  if (!base64 && typeof body.image === 'string') {
    const match = body.image.match(/^data:(image\/[a-z+.-]+);base64,(.*)$/i);
    if (match) {
      mimeType = match[1].toLowerCase();
      base64 = match[2];
    }
  }
  base64 = base64.replace(/\s/g, '');

  if (!base64) {
    send(res, 400, { ok: false, error: 'No image was sent. Include imageBase64.' });
    return;
  }
  if (base64.length > MAX_IMAGE_BASE64_CHARS) {
    send(res, 413, {
      ok: false,
      error: 'That image is too large. Compress it to a 1280px-wide JPEG before scanning.',
    });
    return;
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    mimeType = 'image/jpeg';
  }

  const groqKey = process.env.GROQ_API_KEY?.trim() ?? '';
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';

  if (!groqKey && !geminiKey) {
    send(res, 503, {
      ok: false,
      error:
        'No vision provider is configured. Set GROQ_API_KEY (preferred) and/or GEMINI_API_KEY in the server environment.',
    });
    return;
  }

  const attempts = [];

  if (groqKey) {
    try {
      const raw = await callGroq({ apiKey: groqKey, base64, mimeType });
      send(res, 200, {
        ok: true,
        provider: 'groq',
        model: GROQ_MODEL,
        data: normalizeExtraction(raw),
      });
      return;
    } catch (error) {
      attempts.push({
        provider: 'groq',
        status: error?.status ?? 0,
        message: error instanceof Error ? error.message : 'Groq vision failed.',
      });
      logProviderFailure('groq', GROQ_MODEL, error, 'falling back to Gemini');
    }
  } else {
    attempts.push({ provider: 'groq', status: 0, message: 'GROQ_API_KEY is not set.' });
  }

  if (geminiKey) {
    try {
      const raw = await callGemini({ apiKey: geminiKey, base64, mimeType });
      send(res, 200, {
        ok: true,
        provider: 'gemini',
        model: GEMINI_MODEL,
        fallback: groqKey !== '',
        data: normalizeExtraction(raw),
      });
      return;
    } catch (error) {
      attempts.push({
        provider: 'gemini',
        status: error?.status ?? 0,
        message: error instanceof Error ? error.message : 'Gemini vision failed.',
      });
      logProviderFailure('gemini', GEMINI_MODEL, error, 'no further provider');
    }
  } else {
    attempts.push({ provider: 'gemini', status: 0, message: 'GEMINI_API_KEY is not set.' });
  }

  send(res, 502, {
    ok: false,
    error: 'Every vision provider failed to read this screenshot.',
    attempts,
  });
}

export default handleScanRequest;
