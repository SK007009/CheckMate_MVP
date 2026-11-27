import { ArrowLeft, ScanLine } from 'lucide-react';

import { AppLink } from '../components/AppLink';
import { SiteFooter } from '../components/SiteFooter';

export function NotFoundPage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#07080b] font-sans text-white">
      {/* Faint chessboard so the page still feels like CheckMate. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.13]"
        style={{
          backgroundImage:
            'repeating-conic-gradient(from 0deg at 50% 40%, rgba(148,163,184,0.5) 0deg 90deg, transparent 90deg 180deg)',
          backgroundSize: '120px 120px',
          maskImage: 'radial-gradient(55% 55% at 50% 42%, black 10%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(55% 55% at 50% 42%, black 10%, transparent 75%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(90% 70% at 50% 40%, transparent 20%, rgba(3,6,12,0.85) 70%, #07080b 100%)',
        }}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-amber-400">
          CheckMate · 404
        </p>

        <div className="mt-6 flex items-end justify-center gap-1.5" aria-hidden="true">
          {['♜', '♞', '♝', '♛', '♚'].map((glyph, index) => (
            <span
              key={glyph}
              className={`text-4xl sm:text-5xl ${
                index === 4 ? 'text-amber-300' : 'text-slate-600'
              } ${index === 4 ? '-translate-y-1' : ''}`}
            >
              {glyph}
            </span>
          ))}
        </div>

        <h1 className="mt-7 text-[clamp(2rem,7vw,3.4rem)] font-black leading-none tracking-[-0.03em] text-white">
          404 — Illegal Move
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
          That square isn't on the board. The address may be mistyped, or the page may have been
          moved off it.
        </p>

        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <AppLink
            href="/scan"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-[13px] font-semibold text-[#080c14] transition hover:-translate-y-0.5 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
          >
            <ScanLine size={15} />
            Scan a screenshot
          </AppLink>
          <AppLink
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-[13px] font-semibold text-white/90 transition hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40"
          >
            <ArrowLeft size={15} />
            Back to home
          </AppLink>
        </div>

        <p className="mt-8 text-[11px] text-slate-600">
          Checked the address twice? Try{' '}
          <AppLink href="/methodology" className="text-slate-400 underline underline-offset-2 hover:text-white">
            methodology
          </AppLink>{' '}
          or{' '}
          <AppLink href="/guidelines" className="text-slate-400 underline underline-offset-2 hover:text-white">
            dark patterns
          </AppLink>
          .
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}
