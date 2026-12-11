// The only place that talks to ibog.dk and the books on it. Like Lectio, it
// uses the student's own login: the cookies ibog.dk set when they signed in
// with Unilogin. Every iBog (Systime, Gyldendal, Praxis …) is a TYPO3 site
// with a JSON API: /api/?type=834 is the book (title, table of contents) and
// /api/?id=<page> one page, whose text is HTML (see render.ts).
//
// Each book lives on its own domain and has its own session. When the book
// doesn't know the student yet, we do what its own page does: ask ibog.dk
// whether the student is signed in there, and if so follow the book's login
// redirect through ibog.dk, which sets the book's cookie.

import { extApi, isExtension } from '@/lib/storage';
import { http } from '@/lib/http';
import { IBOG_DOMAINS, IBOG_HOME, IBOG_ORIGINS } from './origins';

export class IbogLoginError extends Error {
  constructor() {
    super('Du er ikke logget ind på ibog.dk');
    this.name = 'IbogLoginError';
  }
}

export class IbogPermissionError extends Error {
  constructor(public origins: string[]) {
    super('Lectiomizer har ikke adgang til ibog.dk endnu');
    this.name = 'IbogPermissionError';
  }
}

export class IbogHttpError extends Error {
  constructor(public status: number) {
    super(`ibog.dk svarede ${status}`);
    this.name = 'IbogHttpError';
  }
}

/** Opens ibog.dk's own login page (Unilogin, Microsoft, Google or e-mail). */
export const IBOG_LOGIN_URL = `${IBOG_HOME}/?id=499&action=login`;

// ---------------------------------------------------------------- permissions

/** The origin pattern that covers a book's host: the publisher's wildcard, or the host itself. */
export function originFor(host: string): string {
  const h = host.toLowerCase();
  if (h === 'ibog.dk') return `${IBOG_HOME}/*`;
  const domain = IBOG_DOMAINS.find((d) => h === d || h.endsWith(`.${d}`));
  return domain ? `https://*.${domain}/*` : `https://${h}/*`;
}

export async function hasIbogAccess(origins: string[] = IBOG_ORIGINS): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.contains({ origins });
  } catch {
    return false;
  }
}

/** Asks for ibog.dk and the publishers' sites (plus `extra` hosts). Must be called in a click handler, before any await. */
export function requestIbogAccess(extra: string[] = []): Promise<boolean> {
  if (!isExtension) return Promise.resolve(true);
  try {
    return Promise.resolve(extApi.permissions.request({ origins: [...new Set([...IBOG_ORIGINS, ...extra])] })).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

// ---------------------------------------------------------------- fetching

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = isExtension
      ? await http(url, { credentials: 'include', headers: { accept: 'application/json' }, signal })
      : // `npm run dev:app`: captured responses (vite.app.config.ts).
        await fetch(`/__ibog?url=${encodeURIComponent(url)}`, { signal });
  } catch (error) {
    // Without the host permission the browser blocks the request outright (CORS).
    if (!signal?.aborted) {
      const origin = originFor(new URL(url).hostname);
      if (!(await hasIbogAccess([origin]))) throw new IbogPermissionError([origin]);
    }
    throw error;
  }
  if (!response.ok && response.status !== 403) throw new IbogHttpError(response.status);
  const type = response.headers.get('content-type') || '';
  if (!type.includes('json')) throw new IbogHttpError(response.status);
  return (await response.json()) as T;
}

interface InitialData {
  site?: {
    metadata?: { title?: string; subtitle?: string; author?: string; publisher?: string; coverImage?: string; isbn13?: string };
    user?: { info?: { id?: string; userName?: string }; loggedInNoAccess?: number };
    environment?: { endpoints?: { common?: { service_jwt?: string } } };
  };
  navigation?: RawNavNode[];
}

const userOf = (data: InitialData) => (data.site?.user?.info?.id ? data.site.user.info.userName || 'Elev' : null);

// ---------------------------------------------------------------- the bookshelf

export interface IBook {
  id: number;
  title: string;
  /** The book's own site, e.g. matahtx.systime.dk. */
  host: string;
  url: string;
  cover: string;
  subjects: string[];
  publisher: string;
  /** Grundbog, Temabog, Antologi … */
  kinds: string[];
  /** A, B, C */
  levels: string[];
  educations: string[];
  isbn: string;
  /** Unix seconds. */
  published: number;
}

export interface Library {
  user: string;
  books: IBook[];
}

interface RawPublication {
  uid: number;
  title: string;
  rawtitle?: string;
  url: string;
  baseurl?: string;
  coverImageUrl?: string;
  displaySubjects?: string[];
  subjects?: string;
  publishers?: string[];
  categoriesNames?: string[];
  categoriesLevels?: string[];
  educations?: string[];
  isbn?: string;
  publishedTstamp?: number;
}

export function toBook(p: RawPublication): IBook | null {
  let url: URL;
  try {
    url = new URL(p.url);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  return {
    id: p.uid,
    title: (p.rawtitle || p.title || '').trim(),
    host: url.hostname.toLowerCase(),
    url: url.origin + '/',
    cover: p.coverImageUrl || '',
    subjects: p.displaySubjects?.length ? p.displaySubjects : (p.subjects || '').split(',').map((s) => s.trim()).filter(Boolean),
    publisher: p.publishers?.[0] || '',
    kinds: p.categoriesNames || [],
    levels: p.categoriesLevels || [],
    educations: p.educations || [],
    isbn: p.isbn || '',
    published: p.publishedTstamp || 0,
  };
}

/** Every iBog the student can read (their own and the school's). Throws IbogLoginError when signed out. */
export async function getLibrary(signal?: AbortSignal): Promise<Library> {
  const [init, list] = await Promise.all([
    getJson<InitialData>(`${IBOG_HOME}/api/?type=834`, signal),
    getJson<{ publications?: RawPublication[] }>(`${IBOG_HOME}/api/?eID=publications_list`, signal),
  ]);
  const user = userOf(init);
  if (!user) throw new IbogLoginError();
  const books = (list.publications || []).map(toBook).filter((b): b is IBook => !!b);
  books.sort((a, b) => a.title.localeCompare(b.title, 'da'));
  return { user, books };
}

// ---------------------------------------------------------------- one book

interface RawNavNode {
  uid: number;
  title: string;
  nav_title?: string;
  nav_hide?: number;
  accessGranted?: boolean;
  children?: RawNavNode[];
}

export interface TocNode {
  id: number;
  title: string;
  locked: boolean;
  children: TocNode[];
}

export interface BookInfo {
  host: string;
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  cover: string;
  /** The book's front page. */
  frontId: number;
  toc: TocNode[];
  isbn: string;
  /** The student's id on ibog.dk. */
  userId: string;
  /** The book's own token for its services (search, highlights); valid for about 8 hours. */
  token: string;
}

export function toToc(nodes: RawNavNode[] | undefined): TocNode[] {
  return (nodes || [])
    .filter((n) => !n.nav_hide && n.uid)
    .map((n) => ({ id: n.uid, title: (n.title || n.nav_title || '').trim(), locked: n.accessGranted === false, children: toToc(n.children) }));
}

/** The table of contents in reading order. */
export function flattenToc(toc: TocNode[]): TocNode[] {
  return toc.flatMap((n) => [n, ...flattenToc(n.children)]);
}

/** Signs the student in on a book's own site through ibog.dk. False when they aren't signed in on ibog.dk either. */
async function signInToBook(origin: string, signal?: AbortSignal): Promise<boolean> {
  if (!isExtension) return false;
  const check = await getJson<{ loggedin?: boolean }>(`${IBOG_HOME}/api/?eID=tx_systimessoserver_loggedin&url=${encodeURIComponent(origin)}`, signal).catch(() => null);
  if (!check?.loggedin) return false;
  // Redirects through ibog.dk and back; the last hop sets the book's session cookie.
  await http(`${origin}/api/?eID=tx_systimessoclient_login&redirect_url=${encodeURIComponent(origin + '/')}`, { credentials: 'include', signal }).catch(() => null);
  return true;
}

export async function getBook(host: string, signal?: AbortSignal): Promise<BookInfo> {
  const origin = `https://${host}`;
  let init = await getJson<InitialData>(`${origin}/api/?type=834`, signal);
  if (!userOf(init)) {
    if (!(await signInToBook(origin, signal))) throw new IbogLoginError();
    init = await getJson<InitialData>(`${origin}/api/?type=834`, signal);
    if (!userOf(init)) throw new IbogLoginError();
  }
  const meta = init.site?.metadata || {};
  const front = init.navigation?.[0];
  return {
    host,
    title: meta.title || '',
    subtitle: meta.subtitle || '',
    author: meta.author || '',
    publisher: meta.publisher || '',
    cover: meta.coverImage || '',
    frontId: front?.uid || 1,
    toc: toToc(front?.children),
    isbn: meta.isbn13 || '',
    userId: init.site?.user?.info?.id || '',
    token: init.site?.environment?.endpoints?.common?.service_jwt || '',
  };
}

export interface RawElement {
  id: number;
  type: string;
  appearance?: { extendedcmsElementType?: string; extendedcmsElementSubType?: string };
  content?: Record<string, any>;
}

export interface RawPage {
  page?: { id?: number; title?: string; breadcrumbs?: { title: string; link: string }[] };
  content?: Record<string, RawElement[]>;
  status?: number;
}

export async function getBookPage(host: string, id: number, signal?: AbortSignal): Promise<RawPage> {
  return getJson<RawPage>(`https://${host}/api/?id=${id}`, signal);
}
