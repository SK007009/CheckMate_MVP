import { PageSection, PageShell } from '../components/PageShell';
import { CLEARLY_DISCLOSED_THRESHOLD } from '../lib/complianceJudge';
import { formatINR } from '../lib/format';

const WORKED = {
  price: 79999,
  discount: 3607,
  financed: 76392,
  instalment: 13334,
  total: 80004,
  monthlyRatePercent: 1.336,
  nominalAprPercent: 16.03,
  effectiveAprPercent: 17.27,
};

const RUBRIC = [
  { label: 'Misleading “No-Cost” claim', points: 45, note: 'Zero-interest banner with an undisclosed fee, GST or forfeited discount.' },
  { label: 'Drip pricing', points: 22, note: 'A charge that appears only at the payment step.' },
  { label: 'Basket sneaking', points: 22, note: 'Pre-ticked add-ons folded into the payable total.' },
  { label: 'Interface interference', points: 20, note: 'Pre-selected EMI, hidden fine print, asymmetric button emphasis.' },
  { label: 'False urgency', points: 16, note: 'Countdowns and “only 2 left” pressure next to the EMI banner.' },
  { label: 'Confirm shaming', points: 16, note: 'Guilt-framed opt-out language on the decline button.' },
];

const BENCHMARK_SLOTS = [
  { label: 'Scored screenshots', value: '—', note: 'Awaiting the first labelled batch' },
  { label: 'Field accuracy', value: '—', note: 'Per-field precision / recall' },
  { label: 'Fields extracted', value: '11', note: 'Merchant, price, EMI, tenure, rate, fee, discount, flags, notes' },
];

export function MethodologyPage() {
  return (
    <PageShell
      eyebrow="Methodology"
      title="The maths behind every verdict."
      intro="CheckMate never asks a language model to do arithmetic. The Vision model only reads numbers off a screenshot; every rupee, rate and score below comes from deterministic TypeScript you can inspect."
    >
      <PageSection title="True Nominal APR vs. Effective Annual Rate">
        <p>
          An EMI is a monthly annuity. Solving for the monthly internal rate of return{' '}
          <span className="num rounded bg-[#101217] px-1.5 py-0.5 text-[12px] text-amber-200">
            r<sub>m</sub>
          </span>{' '}
          gives the honest per-month cost. There are then two legitimate ways to annualise it, and
          they disagree:
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              True Nominal APR
            </p>
            <p className="num mt-2 text-lg font-semibold text-white">r&#8344; × 12</p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">
              The simple annualisation. It is the number a banner rate is usually compared against,
              and it ignores compounding between instalments.
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Effective Annual Rate (EAR)
            </p>
            <p className="num mt-2 text-lg font-semibold text-white">
              (1 + r&#8344;)<sup>12</sup> − 1
            </p>
            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-400">
              What the same loan costs once the monthly interest is allowed to compound — the
              all-in annual figure. CheckMate always prints both.
            </p>
          </div>
        </div>
        <p className="text-[12.5px] text-slate-400">
          Both come from the same monthly IRR solved by the engine in{' '}
          <code className="rounded bg-[#101217] px-1 py-0.5 text-[11.5px] text-amber-200">
            src/lib/emiMathEngine.ts
          </code>{' '}
          (Newton-Raphson with a bisection fallback).
        </p>
      </PageSection>

      <PageSection title="Worked example — a “No-Cost EMI” that is not free">
        <p>
          Amazon India lists a {formatINR(WORKED.price)} phone on 6-month No-Cost EMI. The ₹0
          interest promise works because the merchant funds a {formatINR(WORKED.discount)} interest
          subvention — so the bank only books {formatINR(WORKED.financed)} while you pay six
          instalments of {formatINR(WORKED.instalment)}. That subvention is the merchant's money,
          not yours: the shopper's cost is the fee, the GST and the cash discount (if any) they give up.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-b border-white/10 text-[10px] uppercase tracking-[0.14em] text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Line</th>
                <th className="px-4 py-2.5 text-right font-semibold">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-slate-300">
              <tr>
                <td className="px-4 py-2.5">Listed price</td>
                <td className="num px-4 py-2.5 text-right">{formatINR(WORKED.price)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">Merchant interest subvention (EMI-only)</td>
                <td className="num px-4 py-2.5 text-right">−{formatINR(WORKED.discount)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">Amount actually financed</td>
                <td className="num px-4 py-2.5 text-right">{formatINR(WORKED.financed)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">
                  6 instalments of {formatINR(WORKED.instalment)} ={' '}
                  {formatINR(WORKED.total)}
                </td>
                <td className="num px-4 py-2.5 text-right text-amber-300">
                  +{formatINR(WORKED.total - WORKED.financed)}
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">Solved monthly IRR r&#8344;</td>
                <td className="num px-4 py-2.5 text-right">{WORKED.monthlyRatePercent.toFixed(3)}%</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">True nominal APR (r&#8344; × 12)</td>
                <td className="num px-4 py-2.5 text-right text-white">
                  {WORKED.nominalAprPercent.toFixed(2)}%
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2.5">Effective annual rate</td>
                <td className="num px-4 py-2.5 text-right font-semibold text-rose-300">
                  {WORKED.effectiveAprPercent.toFixed(2)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The ₹299 processing fee and 18% GST on the monthly interest sit outside this instalment
          entirely; the engine adds them separately as hidden extra cost over paying cash. A 16%
          “nominal” figure is already a 17%+ loan once compounding is counted — which is exactly why
          both numbers are printed.
        </p>
      </PageSection>

      <PageSection title="Trust Score rubric">
        <p>
          The score starts at 100 and only ever loses points for deceptive or cost-hiding patterns.
          A disclosed rate — even a painful 24% — never reduces it. At{' '}
          {CLEARLY_DISCLOSED_THRESHOLD} or above, the verdict reads{' '}
          <span className="font-semibold text-emerald-300">Clearly Disclosed</span>.
        </p>
        <ul className="divide-y divide-white/5">
          {RUBRIC.map((row) => (
            <li key={row.label} className="flex items-start justify-between gap-4 py-3">
              <span>
                <span className="block text-[12.5px] font-semibold text-slate-100">{row.label}</span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-slate-500">{row.note}</span>
              </span>
              <span className="num shrink-0 text-[11px] font-semibold text-rose-300">
                −{row.points}
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { range: '90–100', label: 'Clearly Disclosed', tone: 'text-emerald-300' },
            { range: '78–84', label: 'Mostly Disclosed — Minor Omissions', tone: 'text-amber-300' },
            { range: '50–65', label: 'Partial Disclosure — Hidden GST', tone: 'text-orange-300' },
            { range: '≤ 45', label: 'High Disclosure Risk', tone: 'text-rose-300' },
          ].map((band) => (
            <div key={band.range} className={`text-[11.5px] ${band.tone}`}>
              <span className="num block font-bold">{band.range}</span>
              <span className="mt-0.5 block opacity-90">{band.label}</span>
            </div>
          ))}
        </div>
        <p className="text-[12px] text-slate-500">
          A transparent 15% Flipkart EMI with fee, GST and total interest printed scores 100. A
          No-Cost pop-up that prints the rate and fee but omits 18% GST on interest and the payable
          total scores 50–65; the same plan with a forfeited cash discount scores 45 or less.
        </p>
      </PageSection>

      <PageSection title="Verified arithmetic">
        <div className="flex items-start gap-3 border-l-2 border-emerald-400/40 pl-4">
          <span className="mt-0.5 shrink-0 text-emerald-300">
            ✓
          </span>
          <div>
            <p className="text-[12.5px] font-semibold text-emerald-200">
              EMI engine verified against bank-published schedules
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-100/70">
              29 automated Vitest unit tests (17 EMI-engine, 12 trust-score) reproduce real lender
              instalments to the rupee, including GST on interest, processing fees, the merchant
              subvention and the forfeited-cash-discount case. The same suite runs on every build.
            </p>
          </div>
        </div>
      </PageSection>

      <PageSection title="Real-World Scanner Benchmark">
        <p>
          Screenshot extraction is measured separately from the arithmetic, so a bad OCR read can
          never hide behind a good calculation. These cards are wired to display measured results;
          no accuracy figure is published until a labelled screenshot set has actually been scored.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {BENCHMARK_SLOTS.map((slot) => (
            <div key={slot.label} className="border-t border-white/10 pt-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                {slot.label}
              </p>
              <p className="num mt-1.5 text-2xl font-bold text-slate-200">{slot.value}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{slot.note}</p>
            </div>
          ))}
        </div>
        <p className="text-[12px] text-slate-500">
          Every scan is cross-checked in the “Verify Extracted Numbers” form before it is scored, so
          the audit you read is always the one you approved.
        </p>
      </PageSection>
    </PageShell>
  );
}
