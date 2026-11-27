import { useState } from 'react';
import { CheckCircle2, Eraser } from 'lucide-react';

import { PageSection, PageShell } from '../components/PageShell';

const STORAGE_PREFIX = 'checkmate.';
const CUSTOM_PROFILES_KEY = 'checkmate.custom-bank-profiles.v1';

export function PrivacyPage() {
  const [status, setStatus] = useState<string | null>(null);

  function clearLocalData() {
    if (typeof window === 'undefined') return;

    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);

    setStatus(
      keys.length > 0
        ? `Cleared ${keys.length} CheckMate ${keys.length === 1 ? 'key' : 'keys'} from this browser.`
        : 'Nothing to clear — this browser holds no CheckMate data.',
    );
  }

  return (
    <PageShell
      eyebrow="Privacy"
      title="Your screenshot is read once, then forgotten."
      intro="CheckMate is built to work like a calculator, not a database: the image is resized in your browser, relayed once to a Vision model, and the number you approve is the only thing that stays — in your browser, not on a server."
    >
      <PageSection title="What happens to a screenshot">
        <ol className="space-y-4">
          {[
            {
              step: 'In your browser',
              body: 'The file never leaves in original form. It is drawn to a canvas, scaled to 1280px wide and re-encoded as a JPEG at 0.8 quality before anything is sent.',
            },
            {
              step: 'One relay to the Vision model',
              body: 'The compressed JPEG is posted to /api/scan on the CheckMate server. That single request is forwarded to Groq (Qwen 3.8 27B) or Gemini 3.5 Flash-Lite and the extracted numbers are returned to the browser.',
            },
            {
              step: 'No storage, anywhere',
              body: 'The image is held in memory for the duration of the request only. Nothing is written to disk, no database row is created, no object store is touched and no image is kept for analytics. API keys live only in the server environment.',
            },
            {
              step: 'Your approval is the record',
              body: 'The audit is computed from the numbers in the “Verify Extracted Numbers” form — after you can correct them — so a misread digit never silently becomes a verdict.',
            },
          ].map((item) => (
            <li key={item.step} className="border-b border-white/5 pb-4 last:border-0 last:pb-0">
              <p className="text-[12.5px] font-semibold text-slate-100">{item.step}</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">{item.body}</p>
            </li>
          ))}
        </ol>
      </PageSection>

      <PageSection title="What we recommend you blur">
        <p>
          A checkout screenshot often shows more than the EMI card. Before uploading, crop or blur:
        </p>
        <ul className="grid gap-x-6 gap-y-2 text-[12.5px] text-slate-300 sm:grid-cols-2">
          {[
            'Full name and delivery address',
            'Phone number and email',
            'Card or account digits (keep only the EMI plan)',
            'Order IDs and coupon codes',
            'Saved card nicknames or UPI handles',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" />
              {item}
            </li>
          ))}
        </ul>
      </PageSection>

      <PageSection title="Local storage on this device">
        <p>
          The only thing CheckMate persists is custom lender profiles you add yourself, saved under{' '}
          <code className="rounded bg-[#101217] px-1 py-0.5 text-[11.5px] text-amber-200">
            {CUSTOM_PROFILES_KEY}
          </code>{' '}
          in this browser's localStorage (see{' '}
          <code className="rounded bg-[#101217] px-1 py-0.5 text-[11.5px] text-amber-200">
            src/data/bankPlansDb.ts
          </code>
          ). Seeded banks ship with the app; custom ones never sync to a server, so they are present
          on this device only and disappear in a private window.
        </p>
        <div className="mt-1">
          <button
            type="button"
            onClick={clearLocalData}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-900/60 bg-rose-950/40 px-3.5 py-2 text-[12px] font-semibold text-rose-200 transition hover:border-rose-700 hover:bg-rose-950/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
          >
            <Eraser size={14} />
            Clear All Local Data
          </button>
          {status ? (
            <p role="status" className="mt-2.5 text-[11.5px] text-emerald-300">
              {status}
            </p>
          ) : (
            <p className="mt-2.5 text-[11px] text-slate-500">
              Removes every <code className="text-slate-400">{STORAGE_PREFIX}*</code> key from this
              browser. Scan results are held in memory only, so they are already gone on reload.
            </p>
          )}
        </div>
      </PageSection>

      <PageSection title="DPDP-aligned in practice">
        <p>
          The Digital Personal Data Protection Act, 2023 expects purpose limitation, data
          minimisation and erasure on request. CheckMate asks for no account, no email and no
          personal profile; the screenshot is the minimum data needed to read a checkout, and the
          erasure control above is immediate and local. If you have a question about a specific
          request, treat it as a one-off read and re-upload only what the audit needs.
        </p>
      </PageSection>
    </PageShell>
  );
}
