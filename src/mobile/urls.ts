// Which addresses mean what to the phone app: when a login is over, which cookies an
// in-app browser needs, and where a link should open. Pure, so it is easy to test.
import { IBOG_DOMAINS } from '@/lib/ibog/origins';
import { isLectioUrl, isLoginPage } from '@/lib/takeover';

// The patterns go to both shells (NSRegularExpression and java.util.regex), which match
// them case-insensitively: only syntax all three engines share.
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The in-app browser's cue that a Lectio login is over: the student's forside is being
 * asked for. It is the same cue the extension's background uses for its login tab.
 *
 * Anchored to the address's start and path, because the pattern is tested before each
 * request is sent and a match cancels it:
 *  * login.aspx?prevurl=forside.aspx, UniLogin, MitID and the broker pages in between
 *    never match, nor does anything on another site that mentions Lectio's address;
 *  * the address on Lectio that UniLogin returns to is not the forside (lib/takeover.ts
 *    lists them: login*.aspx, /integration/…), so the request that completes the login
 *    always reaches Lectio. Lectio answers it with the session cookies and a redirect
 *    to the forside – which matches.
 * The forside itself is never loaded in the browser; the app loads it with the cookies.
 */
export function loginFinishPattern(schoolId?: string | null): string {
  const school = schoolId && /^\d+$/.test(schoolId) ? schoolId : '\\d+';
  return `^https://(?:www\\.)?lectio\\.dk/lectio/${school}/forside\\.aspx(?:[?#]|$)`;
}

/** The school id in a Lectio address. */
export const schoolOf = (url: string): string | null => /^https:\/\/(?:www\.)?lectio\.dk\/lectio\/(\d+)\//i.exec(url)?.[1] ?? null;

/**
 * Whether a login browser the student closed themselves was left on a page only a
 * signed-in student sees (the school may send them somewhere else than the forside).
 * The app checks the session itself afterwards; this only says whether to expect it.
 */
export function endedSignedIn(url: string, schoolId?: string | null): boolean {
  if (!isLectioUrl(url) || isLoginPage(url)) return false;
  const path = new URL(url).pathname.toLowerCase();
  if (/\/logout\.aspx$/.test(path)) return false;
  return new RegExp(`^/lectio/${schoolId && /^\d+$/.test(schoolId) ? schoolId : '\\d+'}/.+\\.aspx$`).test(path);
}

/**
 * The assistant's sign-in ends when OpenAI sends the browser to the loopback address
 * we gave it. Nothing listens there; the browser stops before asking for it.
 */
export const callbackFinishPattern = (redirectUri: string) => `^${literal(redirectUri)}(?:[?#]|$)`;

const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * The cookies an in-app browser shares with the app's HTTP client for a page: the
 * student's Lectio session on Lectio, their ibog.dk login on ibog.dk and the publishers'
 * sites (lib/ibog/client.ts reads the books with it). Any other site gets none.
 */
export function cookieDomainsFor(url: string): string[] {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return [];
  }
  if (within(host, 'lectio.dk')) return ['lectio.dk'];
  const ibog = ['ibog.dk', ...IBOG_DOMAINS];
  return ibog.some((domain) => within(host, domain)) ? ibog : [];
}

export const isLectioAddress = (url: string) => cookieDomainsFor(url)[0] === 'lectio.dk';

/**
 * Where a link goes:
 *  * app – one of the app's own pages (the router's business);
 *  * browser – a web page: the in-app browser;
 *  * system – mailto:, tel:, webcal: …: whatever app the phone has for it;
 *  * leave – blob:, data: and the like, which only mean something inside the page.
 */
export type LinkKind = 'app' | 'browser' | 'system' | 'leave';

export function linkKind(href: string, base: string): LinkKind {
  let url: URL;
  let app: URL;
  try {
    app = new URL(base);
    url = new URL(href, base);
  } catch {
    return 'leave';
  }
  // By scheme and host: the origin of the app's own scheme on iOS (capacitor://localhost) is opaque.
  if (url.protocol === app.protocol && url.host === app.host) return 'app';
  if (url.protocol === 'http:' || url.protocol === 'https:') return 'browser';
  if (/^(blob|data|javascript|about|file):$/.test(url.protocol)) return 'leave';
  return 'system';
}
