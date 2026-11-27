import { AppLink } from './AppLink';

const FOOTER_LINKS = [
  { label: 'Scanner', href: '/scan' },
  { label: 'Methodology', href: '/methodology' },
  { label: 'Dark Patterns', href: '/guidelines' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Disclaimer', href: '/disclaimer' },
  { label: 'About', href: '/about' },
];

export const MICRO_DISCLAIMER =
  'CheckMate is an independent educational audit tool — not legal or financial advice. ' +
  'Uploaded screenshots are processed ephemerally and never stored.';

export function SiteFooter() {
  return (
    <footer className="relative z-10 mt-16 border-t border-white/10 bg-[#07080b]/85">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-md">
            <AppLink
              href="/"
              className="text-sm font-bold tracking-tight text-white transition hover:text-amber-300"
            >
              Check<span className="text-amber-400">Mate</span>
            </AppLink>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{MICRO_DISCLAIMER}</p>
          </div>

          <nav aria-label="Footer" className="sm:text-right">
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-400 sm:justify-end">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <AppLink
                    href={link.href}
                    className="transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                  >
                    {link.label}
                  </AppLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <p className="mt-7 border-t border-white/10 pt-4 text-[10px] leading-relaxed text-slate-600">
          © {new Date().getFullYear()} CheckMate · Built for Indian online shoppers. Merchant names
          in sample screenshots are third-party trademarks used strictly for educational
          demonstration.
        </p>
      </div>
    </footer>
  );
}
