// "Åbn Lectiomizer i stedet for Lectio" (Indstillinger → Udseende): when it is on, a
// declarativeNetRequest session rule (takeoverRule) redirects a tab's request for Lectio's
// front door to the app before Lectio answers, so it works logged out too (Lectio sends the
// forside straight on to Unilogin) and Lectio never flashes. Pure, so it is easy to test;
// background.ts keeps the rule and the list of excluded tabs up to date.
//
// The original Lectio always stays reachable:
//  * only the front door is taken over (lectio.dk, /lectio/, /lectio/<school>/, default.aspx
//    and forside.aspx without parameters), never a deeper Lectio page or another school;
//  * a tab that has shown a Lectio page is left alone, so clicking around inside Lectio stays
//    on Lectio. Login pages don't count, so logging in and landing on the forside still opens
//    the app (except in the app's own login tab, which the background closes itself);
//  * `?lectiomizer=fra` in the address always shows Lectio (the app's "Original Lectio" links).
import { schoolRoot } from './lectio/paths';

/** Query parameter that always shows the original Lectio (any parameter does; this one says why). */
export const BYPASS_PARAM = 'lectiomizer';

/** The school's Lectio forside, marked so it is never sent to the app. */
export const originalLectioUrl = (schoolId: string) => `${schoolRoot(schoolId)}forside.aspx?${BYPASS_PARAM}=fra`;

const lectioPath = (href: string): string | null => {
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && /^(www\.)?lectio\.dk$/i.test(url.hostname) ? url.pathname.toLowerCase() : null;
  } catch {
    return null;
  }
};

export const isLectioUrl = (href: string | null | undefined) => !!href && lectioPath(href) != null;

/** Login pages, which don't exclude a tab: after logging in Lectio lands on the forside. */
export function isLoginPage(href: string): boolean {
  const path = lectioPath(href) ?? '';
  return /\/(login[^/]*|default)\.aspx$/.test(path) || /\/integration\//.test(path) || /^\/(lectio\/?)?$/.test(path);
}

/** Session rule id of the redirect. */
export const TAKEOVER_RULE_ID = 1;

/** The declarativeNetRequest rule that sends the front door to the app, except in `excludedTabIds`. */
export function takeoverRule(schoolId: string, excludedTabIds: number[], appPath = '/app.html') {
  if (!/^\d+$/.test(schoolId)) throw new Error(`Ugyldigt skole-id: ${schoolId}`);
  return {
    id: TAKEOVER_RULE_ID,
    priority: 1,
    action: { type: 'redirect' as const, redirect: { extensionPath: appPath } },
    condition: {
      // No query string: ?lectiomizer=fra (and any other parameter, e.g. ?elevid=) is never redirected.
      regexFilter: `^https://(www\\.)?lectio\\.dk/(lectio/(${schoolId}/((forside|default)\\.aspx)?)?)?$`,
      isUrlFilterCaseSensitive: false,
      resourceTypes: ['main_frame' as const],
      ...(excludedTabIds.length ? { excludedTabIds } : {}),
    },
  };
}
