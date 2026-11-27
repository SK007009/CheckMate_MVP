import { useState } from 'react';
import { RotateCcw } from 'lucide-react';

import { AppLink } from './AppLink';
import { ChessHero3D } from './ChessHero3D';

export interface LandingHeroProps {
  /** Enters the scanner at `/scan` with nothing loaded. */
  onStartScan: () => void;
  /** Enters the scanner at `/scan` with the first real checkout preset analysed. */
  onTrySample: () => void;
}

const FOOTER_LINKS = [
  { label: 'Methodology', href: '/methodology' },
  { label: 'Guidelines', href: '/guidelines' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Disclaimer', href: '/disclaimer' },
  { label: 'About', href: '/about' },
];

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function LandingHero({ onStartScan, onTrySample }: LandingHeroProps) {
  const [webglAvailable, setWebglAvailable] = useState(supportsWebGL);
  const [replayKey, setReplayKey] = useState(0);

  return (
    <section className="relative isolate min-h-[100svh] w-full overflow-hidden bg-[#050608]">
      {/* 3D stage, or a graceful CSS stand-in when WebGL is missing. */}
      {webglAvailable ? (
        <ChessHero3D
          replayKey={replayKey}
          onUnavailable={() => setWebglAvailable(false)}
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(70% 55% at 68% 38%, rgba(255,164,92,0.22) 0%, rgba(120,52,28,0.18) 38%, transparent 72%),' +
              'radial-gradient(120% 90% at 50% 120%, #0d0f14 0%, #07080b 55%, #07080b 100%)',
          }}
        >
          <div
            className="absolute inset-0 opacity-[0.16]"
            style={{
              backgroundImage:
                'repeating-conic-gradient(from 0deg at 70% 45%, rgba(255,255,255,0.075) 0deg 45deg, transparent 45deg 90deg),' +
                'linear-gradient(180deg, transparent 58%, rgba(3,6,12,0.9) 100%)',
              backgroundSize: '340px 340px, 100% 100%',
              maskImage: 'radial-gradient(60% 55% at 70% 45%, black 20%, transparent 78%)',
              WebkitMaskImage: 'radial-gradient(60% 55% at 70% 45%, black 20%, transparent 78%)',
            }}
          />
        </div>
      )}

      {/*
        Left-only editorial scrim: the right side of the viewport stays an
        unveiled scene, so the Queen's crown, the shattering King and the
        horizon board are never dimmed. Mirrors bg-gradient-to-r
        from-[#050608]/92 via-[#050608]/50 to-transparent.
      */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-full sm:w-[78%]"
        style={{
          background:
            'linear-gradient(to right, rgba(5,6,8,0.92) 0%, rgba(5,6,8,0.5) 45%, rgba(5,6,8,0) 78%)',
        }}
      />
      {/* Mobile-only foot fade so the copy stays legible in a 9:16 crop. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] sm:hidden"
        style={{
          background:
            'linear-gradient(to top, rgba(5,6,8,0.92) 0%, rgba(5,6,8,0.45) 55%, rgba(5,6,8,0) 100%)',
        }}
      />

      {/* Content */}
      <div className="relative z-10 flex min-h-[100svh] flex-col justify-between px-5 pb-8 pt-6 sm:px-8 sm:pb-10 lg:px-14">
        <span className="text-lg font-bold tracking-tight text-white">
          Check<span className="text-amber-300">Mate</span>
        </span>

        <div className="mt-16 flex flex-1 items-end pb-2 lg:mt-0 lg:items-center lg:pb-8">
          <div className="max-w-xl">
            <h1 className="mt-5 text-[clamp(2.1rem,6.4vw,4.4rem)] font-black leading-[1.03] tracking-[-0.03em] text-white">
              Expose the Hidden Cost.{' '}
              <span className="bg-gradient-to-br from-amber-200 via-amber-300 to-rose-300 bg-clip-text text-transparent">
                Checkmate Dark Patterns.
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-slate-300/90 sm:text-base">
              Upload any Indian checkout screenshot to uncover true nominal vs. effective APR,
              hidden GST, and deceptive No-Cost EMI claims in seconds.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onStartScan}
                className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-[#080c14] shadow-[0_10px_40px_-12px_rgba(255,255,255,0.55)] transition hover:-translate-y-0.5 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:w-auto"
              >
                Get Started
                <span className="transition-transform group-hover:translate-x-0.5">&rarr;</span>
              </button>
              <button
                type="button"
                onClick={onTrySample}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-6 py-3.5 text-sm font-semibold text-white/90 backdrop-blur transition hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40 sm:w-auto"
              >
                Try Live Sample
              </button>
            </div>

            <p className="mt-5 text-[11px] uppercase tracking-[0.16em] text-white/35">
              Real Amazon &amp; Flipkart checkouts &middot; No signup
            </p>
          </div>
        </div>

        <nav
          aria-label="Site information"
          className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 pr-24 text-[11px] text-white/40 sm:pr-32"
        >
          {FOOTER_LINKS.map((link) => (
            <AppLink
              key={link.href}
              href={link.href}
              className="transition hover:text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40"
            >
              {link.label}
            </AppLink>
          ))}
        </nav>
      </div>

      {/* Replay — bottom-right, useful for screen recordings. */}
      <button
        type="button"
        onClick={() => setReplayKey((key) => key + 1)}
        className="absolute bottom-6 right-5 z-20 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/35 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/55 backdrop-blur transition hover:border-white/25 hover:text-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40 sm:bottom-8 sm:right-8"
      >
        <RotateCcw size={12} />
        Replay Move
      </button>
    </section>
  );
}
