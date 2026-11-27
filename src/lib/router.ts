/**
 * Tiny client-side router: no dependency, just history + one custom event.
 *
 * `navigate()` pushes (or replaces) the path and announces it, so App re-reads
 * `window.location.pathname`. Browser back/forward is handled separately by the
 * `popstate` listener inside App.
 */

export const ROUTE_CHANGE_EVENT = 'checkmate:route-change';

export function currentPath(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname;
}

export function navigate(
  path: string,
  options: { replace?: boolean; scroll?: boolean } = {},
): void {
  if (typeof window === 'undefined') return;
  const { replace = false, scroll = true } = options;

  if (window.location.pathname !== path) {
    if (replace) window.history.replaceState({}, '', path);
    else window.history.pushState({}, '', path);
  }

  window.dispatchEvent(new Event(ROUTE_CHANGE_EVENT));
  if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
}
