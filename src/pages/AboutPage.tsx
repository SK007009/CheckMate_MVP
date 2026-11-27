import { ArrowUpRight, GitBranch, Mail } from 'lucide-react';

import { PageSection, PageShell } from '../components/PageShell';
import { AppLink } from '../components/AppLink';

export function AboutPage() {
  return (
    <PageShell
      eyebrow="About"
      title="Built because “0% interest” never was."
      intro="CheckMate started with a simple annoyance: a checkout that advertised No-Cost EMI, then charged a processing fee, GST on interest, and a discount you had already earned by paying cash."
    >
      <PageSection title="The story">
        <p>
          The maths to expose that offer is not exotic — it is a present-value equation every
          lending system already runs. What was missing was a tool that would read the checkout you
          were actually looking at, apply that equation honestly, and then say plainly whether the
          page disclosed the result before you tapped Pay.
        </p>
        <p>
          So the build followed one rule: the model reads, the code calculates. A Vision model
          extracts the visible numbers; deterministic TypeScript computes the monthly IRR, the true
          nominal APR, the effective annual rate and the trust score. If the arithmetic is wrong, it
          is wrong in a file you can open, test and fix — not inside a black box.
        </p>
        <p>
          The visual language is deliberately a chessboard. A dark-pattern checkout is a trap set in
          advance; naming the trap is the move that ends it.
        </p>
      </PageSection>

      <PageSection title="What it refuses to do">
        <ul className="grid gap-2 text-[12.5px] text-slate-300 sm:grid-cols-2">
          {[
            'No accounts, no email wall, no tracking pixel',
            'No stored screenshots — the image is read once',
            'No “legal violation” verdicts — only disclosure gaps',
            'No arithmetic inside the language model',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/70" />
              {item}
            </li>
          ))}
        </ul>
      </PageSection>

      <PageSection title="Open source">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-[#101217] text-slate-300">
              <GitBranch size={16} />
            </span>
            <div>
              <p className="text-[12.5px] font-semibold text-slate-100">Source & test suite</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                The engine, judge rules and their 21 Vitest cases are meant to be read. Repository
                link is a placeholder until the public mirror is published.
              </p>
            </div>
          </div>
          <a
            href="https://github.com"
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11.5px] font-semibold text-slate-300 transition hover:border-amber-400/40 hover:text-white"
          >
            GitHub
            <ArrowUpRight size={13} />
          </a>
        </div>
      </PageSection>

      <PageSection title="Report a tricky checkout">
        <div className="border-t border-white/10 pt-5">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-400 text-zinc-950 font-semibold">
              <Mail size={16} />
            </span>
            <div>
              <p className="text-[13px] font-bold text-white">Report a Tricky Checkout Screenshot</p>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
                Found an offer that hides a fee, folds GST into a “0%” claim, or changes the payable
                total at the last step? That is the most useful bug report this project can get.
              </p>
            </div>
          </div>
          <ol className="mt-4 space-y-2 text-[12px] text-slate-300">
            <li className="flex gap-2">
              <span className="num shrink-0 text-amber-400">1.</span>
              Capture the full checkout step, including the fine print and the payable total.
            </li>
            <li className="flex gap-2">
              <span className="num shrink-0 text-amber-400">2.</span>
              Blur your name, address, phone and card digits before sharing.
            </li>
            <li className="flex gap-2">
              <span className="num shrink-0 text-amber-400">3.</span>
              Include the merchant, tenure and whether the discount was forfeited.
            </li>
          </ol>
          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
            Send it through the project repository linked above. Do not include card numbers, OTPs or
            account credentials — no audit needs them.
          </p>
        </div>
      </PageSection>

      <PageSection title="Start with a real checkout">
        <p>
          The fastest way to see the difference between a banner and a bill is one of the bundled
          samples.
        </p>
        <AppLink
          href="/scan"
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[12.5px] font-semibold text-[#080c14] transition hover:bg-amber-50"
        >
          Open the scanner
          <ArrowUpRight size={14} />
        </AppLink>
      </PageSection>
    </PageShell>
  );
}
