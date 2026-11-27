import type { ReactNode } from 'react';
import { AppLink } from './AppLink';
import { SiteFooter } from './SiteFooter';
import { currentPath } from '../lib/router';

const NAV_LINKS = [
  { label: 'Scanner', href: '/scan' },
  { label: 'Methodology', href: '/methodology' },
  { label: 'Dark Patterns', href: '/guidelines' },
];

export interface PageShellProps {
  eyebrow: string;
  title: string;
  intro?: string;
  children: ReactNode;
}

/** Dark editorial shell shared by every informational page. */
export function PageShell({ eyebrow, title, intro, children }: PageShellProps) {
  const path = currentPath();

  return (
    <div className="relative flex min-h-screen flex-col bg-[#07080b] font-sans text-white selection:bg-amber-400 selection:text-zinc-950">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07080b]/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <AppLink
            href="/"
            aria-label="CheckMate home"
            className="flex items-center gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <span className="text-base font-bold tracking-tight">
              Check<span className="text-amber-400">Mate</span>
            </span>
          </AppLink>

          <nav aria-label="Main" className="flex items-center gap-3 text-[11px] font-semibold sm:gap-5 sm:text-xs">
            {NAV_LINKS.map((link) => {
              const active = path === link.href;
              return (
                <AppLink
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-md px-1.5 py-1 transition ${
                    active ? 'text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {link.label}
                </AppLink>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-5 py-12 sm:px-6 sm:py-16">
        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-400">
          {eyebrow}
        </p>
        <h1 className="mt-3 text-3xl font-black leading-tight tracking-tight text-white sm:text-[2.6rem]">
          {title}
        </h1>
        {intro ? (
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-[15px]">
            {intro}
          </p>
        ) : null}

        <div className="mt-9 space-y-10">{children}</div>

        <p className="mt-12 border-t border-white/10 pt-5 text-[11px] leading-relaxed text-slate-500">
          Questions about a finding? Read the{' '}
          <AppLink href="/methodology" className="text-amber-300 underline decoration-amber-500/50 underline-offset-2 hover:text-amber-200">
            methodology
          </AppLink>{' '}
          and the{' '}
          <AppLink href="/disclaimer" className="text-amber-300 underline decoration-amber-500/50 underline-offset-2 hover:text-amber-200">
            disclaimer
          </AppLink>
          , then verify against your bank's Key Fact Statement.
        </p>
      </main>

      <SiteFooter />
    </div>
  );
}

/** Small titled block used inside the pages. */
export function PageSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h2>
      <div className="mt-3 space-y-3 text-[13.5px] leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}
