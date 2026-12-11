// Links out of the app, without the pages knowing they are in one. In the extension
// `<a target="_blank">` and window.open make a new tab; the phone app has no tabs, so web
// pages open in the in-app browser (Lectio's with the student's session) and mailto:,
// tel: and the like go to the phone's own apps.
import type { PlatformHost } from '@/lib/platform';
import { linkKind } from './urls';

export function handleLinks(openUrl: PlatformHost['openUrl']) {
  const goes = (href: string) => {
    const kind = linkKind(href, document.baseURI);
    return kind === 'browser' || kind === 'system';
  };

  // On `document`, so a page's own click handlers (React's sit on the root below) have had
  // their say: a link the app already handled, or turned into one of its routes, is left alone.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const link = (event.target as Element | null)?.closest?.('a[href]');
    const href = link?.getAttribute('href');
    if (!link || !href || href.startsWith('#') || !goes(href)) return;
    event.preventDefault();
    void openUrl(new URL(href, document.baseURI).href);
  });

  const open = window.open.bind(window);
  window.open = (url?: string | URL, target?: string, features?: string) => {
    if (url == null || url === '' || !goes(String(url))) return open(url, target, features);
    void openUrl(new URL(String(url), document.baseURI).href);
    return null; // no window to hand back: callers that only open a page don't use it
  };
}
