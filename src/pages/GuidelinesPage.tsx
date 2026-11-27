import { ArrowUpRight } from 'lucide-react';

import { PageSection, PageShell } from '../components/PageShell';

const PATTERNS = [
  {
    name: 'Drip Pricing',
    clause: 'CCPA Dark Patterns Guidelines, 2023 — Clause 8',
    look: 'A processing fee, convenience fee or “+ taxes” line that only appears at the payment step.',
    checkmate:
      'Compares the dropzone facts with the payable total, then adds any fee or GST on interest to the all-in cost before computing APR.',
  },
  {
    name: 'Misleading “No-Cost” Bait & Switch',
    clause:
      'CCPA Guidelines, 2023 (false / misleading claims) · RBI Master Direction on Credit Card & Debit Card (upfront charges & interest)',
    look: '“0% interest · No-Cost EMI” printed above an instalment that quietly excludes a fee, GST or a forfeited upfront discount.',
    checkmate:
      'Turns the forfeited discount and fee into a real monthly IRR, then prints nominal APR and effective annual rate side by side.',
  },
  {
    name: 'Basket Sneaking',
    clause: 'CCPA Dark Patterns Guidelines, 2023 — Clause 2',
    look: 'Seat selection, protection plans or “recommended” add-ons already ticked and folded into the amount payable.',
    checkmate:
      'Reads the pre-ticked total, separates it from the product price and reports the sneaked amount as its own line.',
  },
  {
    name: 'Interface Interference',
    clause: 'CCPA Dark Patterns Guidelines, 2023 — Clause 6',
    look: 'EMI pre-selected over pay-in-full, the rate buried in 9px fine print, or a bright “Accept” against a grey “No thanks”.',
    checkmate:
      'Flags hidden GST / APR disclosure and pre-selected options as interface interference with the exact evidence quoted.',
  },
  {
    name: 'False Urgency',
    clause: 'CCPA Dark Patterns Guidelines, 2023 — Clause 1',
    look: '“Deal ends in 04:12”, “Only 2 seats left” or a stock countdown sitting right next to the EMI banner.',
    checkmate:
      'Records the countdown or scarcity claim verbatim so the dossier can quote it rather than paraphrase.',
  },
];

export function GuidelinesPage() {
  return (
    <PageShell
      eyebrow="Dark patterns"
      title="What CheckMate audits — and where it comes from."
      intro="Five patterns, each mapped to the Indian rule that governs it. Everything below is a disclosure test: was the true all-in cost on the page before payment, or not?"
    >
      <div className="space-y-6">
        {PATTERNS.map((pattern, index) => (
          <article
            key={pattern.name}
            className="border-b border-white/5 pb-6 last:border-0 last:pb-0"
          >
            <div className="flex items-start gap-3">
              <span className="num mt-0.5 w-8 shrink-0 text-2xl font-black leading-none text-amber-400">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold leading-snug text-white">{pattern.name}</h2>
                <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-amber-400/80">
                  {pattern.clause}
                </p>
                <p className="mt-3 text-[12.5px] leading-relaxed text-slate-300">
                  <span className="font-semibold text-slate-100">What it looks like: </span>
                  {pattern.look}
                </p>
                <p className="mt-2 text-[12.5px] leading-relaxed text-slate-400">
                  <span className="font-semibold text-slate-300">What CheckMate checks: </span>
                  {pattern.checkmate}
                </p>
              </div>
            </div>
          </article>
        ))}
      </div>

      <PageSection title="The 2026 e-commerce amendment">
        <p>
          India's E-Commerce (Amendment) Rules, 2026 push marketplace sellers toward clearer
          pre-purchase disclosure of charges and responsibility for listings. CheckMate is not a
          compliance certificate and does not claim to implement those rules; its all-in-cost and
          fine-print checks simply point in the same direction. Where the rules and this audit
          differ, the rules and your bank's Key Fact Statement prevail.
        </p>
      </PageSection>

      <PageSection title="If a checkout misled you">
        <p>
          A finding here is a prompt to escalate, not a ruling. The National Consumer Helpline is
          the official first step for an Indian consumer grievance, and CheckMate can draft the
          dossier for you from the audit screen.
        </p>
        <a
          href="https://consumerhelpline.gov.in"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/15 px-4 py-3 text-[12.5px] font-semibold text-amber-200 transition hover:border-amber-400 hover:bg-amber-400/25"
        >
          National Consumer Helpline — consumerhelpline.gov.in
          <ArrowUpRight size={14} />
        </a>
        <p className="text-[12px] text-slate-500">
          Helpline <span className="num font-semibold text-slate-300">1915</span> · free for
          consumers in India.
        </p>
      </PageSection>
    </PageShell>
  );
}
