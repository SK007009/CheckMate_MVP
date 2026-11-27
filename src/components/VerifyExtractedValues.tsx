import { CheckCircle2, PencilLine } from 'lucide-react';
import type { ExtractedEmiOption, ExtractedScreenshotData } from '../services/visionScanner';
import { formatINR } from '../lib/format';

export interface VerifyExtractedValuesProps {
  extracted: ExtractedScreenshotData;
  planIndex: number;
  onChange: (next: ExtractedScreenshotData) => void;
}

const fieldClass =
  'mt-1 w-full rounded-lg border border-white/10 bg-[#0b0d12] px-2.5 py-1.5 text-sm font-semibold tabular-nums text-white outline-none transition focus:border-amber-400';

function NumberInput(props: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  prefix?: string;
  suffix?: string;
  step?: number;
  hint?: string;
}) {
  const { label, value, onChange, prefix, suffix, step = 1, hint } = props;
  return (
    <label className="block">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </span>
      <span className="relative block">
        {prefix ? (
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">
            {prefix}
          </span>
        ) : null}
        <input
          type="number"
          min={0}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(event) => {
            const next = Number.parseFloat(event.target.value);
            onChange(Number.isFinite(next) ? Math.max(0, next) : 0);
          }}
          className={`${fieldClass} ${prefix ? 'pl-6' : ''} ${suffix ? 'pr-10' : ''}`}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">
            {suffix}
          </span>
        ) : null}
      </span>
      {hint ? <span className="mt-1 block text-[10px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

function Switch(props: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}) {
  const { label, checked, onChange, hint } = props;
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0b0d12] px-2.5 py-2 text-left transition hover:border-amber-400/30"
    >
      <span className="min-w-0">
        <span className="block text-[11.5px] font-semibold text-slate-200">{label}</span>
        {hint ? <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{hint}</span> : null}
      </span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
          checked ? 'bg-amber-400' : 'bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            checked ? 'left-[1.1rem]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

/**
 * Every number the Vision model read, editable before the audit prices it.
 * Corrections patch the extracted plan in place, so the whole report — APR,
 * GST, trust score and complaint — recomputes from the corrected facts.
 */
export function VerifyExtractedValues({ extracted, planIndex, onChange }: VerifyExtractedValuesProps) {
  const plan: ExtractedEmiOption | undefined =
    extracted.emiOptionsShown[planIndex] ?? extracted.emiOptionsShown[0];
  const confidence = extracted.extractionConfidence;

  function patchPlan(patch: Partial<ExtractedEmiOption>) {
    if (!plan) return;
    const targetIndex = extracted.emiOptionsShown.indexOf(plan);
    onChange({
      ...extracted,
      emiOptionsShown: extracted.emiOptionsShown.map((option, index) =>
        index === targetIndex ? { ...option, ...patch } : option,
      ),
    });
  }

  function patchViolations(patch: Partial<ExtractedScreenshotData['detectedUiViolations']>) {
    onChange({
      ...extracted,
      detectedUiViolations: { ...extracted.detectedUiViolations, ...patch },
    });
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-[#0b0c10] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <PencilLine size={14} className="text-amber-400" /> Verify Extracted Numbers
          </h2>
          <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-500">
            The Vision model only transcribes. Correct anything it misread — every figure below
            feeds the audit directly, so the report recomputes as you type.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="flex items-center gap-1 rounded-full border border-white/10 bg-[#101217] px-2.5 py-1 text-[10px] font-semibold text-slate-300">
            <CheckCircle2 size={11} className="text-amber-400" />
            {typeof confidence === 'number' ? `${Math.round(confidence * 100)}% confidence` : 'Editable'}
          </span>
          <span className="max-w-[16rem] text-right text-[10px] leading-snug text-slate-500">
            {extracted.scannerEngineUsed ?? 'Vision extraction'}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block sm:col-span-2 lg:col-span-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Merchant
          </span>
          <input
            type="text"
            value={extracted.platformName}
            onChange={(event) => onChange({ ...extracted, platformName: event.target.value })}
            className={fieldClass}
          />
        </label>

        <NumberInput
          label="Product price"
          prefix="₹"
          value={extracted.listedProductPriceINR}
          onChange={(next) => onChange({ ...extracted, listedProductPriceINR: Math.round(next) })}
          hint="Cash price, not the MRP or the EMI total"
        />

        {plan ? (
          <>
            <label className="block">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Lender
              </span>
              <input
                type="text"
                value={plan.bankOrLenderName}
                onChange={(event) => patchPlan({ bankOrLenderName: event.target.value })}
                className={fieldClass}
              />
              {plan.planLabel ? (
                <span className="mt-1 block text-[10px] text-slate-500">{plan.planLabel}</span>
              ) : null}
            </label>
            <NumberInput
              label="Monthly EMI amount"
              prefix="₹"
              value={plan.monthlyEmiShownINR}
              onChange={(next) => patchPlan({ monthlyEmiShownINR: Math.round(next) })}
              hint={`As printed · ${formatINR(plan.monthlyEmiShownINR)}`}
            />
            <NumberInput
              label="Tenure"
              suffix="months"
              value={plan.tenureMonths}
              onChange={(next) => patchPlan({ tenureMonths: Math.round(next) })}
            />
            <NumberInput
              label="Advertised rate"
              suffix="% p.a."
              step={0.01}
              value={plan.nominalInterestRateShownPa ?? 0}
              onChange={(next) =>
                patchPlan({ nominalInterestRateShownPa: Number(next.toFixed(2)) })
              }
              hint="What the page prints; 0 means no rate was shown"
            />
            <NumberInput
              label="Processing fee (ex-GST)"
              prefix="₹"
              value={plan.processingFeeShownINR ?? 0}
              onChange={(next) =>
                patchPlan({ processingFeeShownINR: next > 0 ? Math.round(next) : undefined })
              }
            />
            <NumberInput
              label="Merchant subvention (EMI interest discount)"
              prefix="₹"
              value={plan.upfrontInterestDiscountShownINR ?? 0}
              onChange={(next) =>
                patchPlan({
                  upfrontInterestDiscountShownINR: next > 0 ? Math.round(next) : undefined,
                })
              }
              hint="The EMI-only interest discount that funds a “no-cost” claim"
            />
            <NumberInput
              label="Forfeited Cash / Full-Swipe Discount (optional)"
              prefix="₹"
              value={plan.forfeitedCashDiscountShownINR ?? 0}
              onChange={(next) =>
                patchPlan({
                  forfeitedCashDiscountShownINR: next > 0 ? Math.round(next) : undefined,
                })
              }
              hint="Leave at ₹0 unless a separate cash-only bank discount is lost on EMI — this is not the interest subvention"
            />
            <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-1">
              <Switch
                label={'"No-Cost / 0% interest" claim'}
                checked={plan.isMarkedNoCost}
                onChange={(next) => patchPlan({ isMarkedNoCost: next })}
                hint="Off = a standard interest-bearing EMI"
              />
              <Switch
                label="GST on interest disclosed"
                checked={!extracted.detectedUiViolations.isGstAndAprHiddenInFinePrint}
                onChange={(next) => patchViolations({ isGstAndAprHiddenInFinePrint: !next })}
                hint="Off = GST appears only in fine print"
              />
            </div>
          </>
        ) : (
          <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/90 sm:col-span-2 lg:col-span-2">
            No instalment was readable in this screenshot, so no plan could be priced. Set the
            product price, re-scan, or price the plan yourself under Custom EMI breakdown.
          </p>
        )}
      </div>

      {extracted.rawNotes ? (
        <div className="mt-3 rounded-xl border border-white/10 bg-[#101217] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Model notes on fine print
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{extracted.rawNotes}</p>
        </div>
      ) : null}
    </section>
  );
}
