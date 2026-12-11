// The services every iBog's own reader uses, called the same way it does: with
// the book's token (BookInfo.token) as a Bearer header, not cookies.
//
// - Search: Systime's search index (solr-proxy) holds every element of every
//   book, so one call finds text anywhere in a book, and one call per 50
//   assignments lists all of a book's assignments, instead of fetching pages.
// - Highlights and notes: the same store ibog's reader saves to, so what the
//   student marks here is there too, and the other way round.

import { isExtension } from '@/lib/storage';
import { http } from '@/lib/http';
import { IbogHttpError, IbogPermissionError, hasIbogAccess, originFor } from './client';

const SEARCH = 'https://solr-proxy.eu-west-1.systime.dk/api/v2';
const HIGHLIGHTS = 'https://highlights.services.systime.dk/v2';

async function serviceJson<T>(url: string, token: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T | null> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  const request: RequestInit = { method: init.method || 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: init.signal };
  let response: Response;
  try {
    // `npm run dev:app` passes these through (vite.app.config.ts).
    response = await http(isExtension ? url : `/__ibogsvc?url=${encodeURIComponent(url)}`, request);
  } catch (error) {
    if (!init.signal?.aborted) {
      const origin = originFor(new URL(url).hostname);
      if (!(await hasIbogAccess([origin]))) throw new IbogPermissionError([origin]);
    }
    throw error;
  }
  if (response.status === 204) return null;
  if (!response.ok) throw new IbogHttpError(response.status);
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : null;
}

// ---------------------------------------------------------------- search

interface RawHit {
  id: string;
  type: string;
  title?: string;
  title_html?: string;
  page_title?: string;
  breadcrumb?: { uid: number; title: string }[];
  category?: string;
  url: string;
  snippets?: string[];
  nav_path?: number[];
}

interface RawSearch {
  total?: number;
  pages?: number;
  hits?: RawHit[];
  did_you_mean?: string | null;
}

export interface SearchHit {
  /** The page it is on. */
  pageId: number;
  /** The element on the page (tt_content uid), when it is one. */
  cid: number | null;
  /** HTML: the title with the search words in <mark>. */
  titleHtml: string;
  pageTitle: string;
  /** From the chapter down to the page, without the book itself. */
  crumbs: { id: number; title: string }[];
  /** HTML: text around the words found, the words in <mark>. */
  snippets: string[];
  category: string;
  /** For keeping the book's order. */
  order: number[];
}

export interface SearchResult {
  total: number;
  pages: number;
  hits: SearchHit[];
  didYouMean: string;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Text from the index as safe HTML, keeping only its <mark> around the words found. */
export const markedText = (s: string) =>
  (s || '')
    // The index already escapes some characters (&#x27;); keep those entities.
    .replace(/&(?!(#\d+|#x[\da-f]+|[a-z]+);)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/&lt;(\/?)mark&gt;/g, '<$1mark>');

export function toHit(h: RawHit): SearchHit | null {
  let url: URL;
  try {
    url = new URL(h.url);
  } catch {
    return null;
  }
  const pageId = Number(url.searchParams.get('id'));
  if (!Number.isInteger(pageId) || pageId <= 0) return null;
  const cid = Number(/^#c(\d+)$/.exec(url.hash)?.[1]);
  // The breadcrumb comes deepest first and ends with the book.
  const crumbs = [...(h.breadcrumb || [])].reverse().slice(1).map((c) => ({ id: c.uid, title: c.title }));
  return {
    pageId,
    cid: cid || null,
    titleHtml: markedText(h.title_html || h.title || h.page_title || ''),
    pageTitle: h.page_title || '',
    crumbs,
    snippets: (h.snippets || []).map(markedText),
    category: h.category || '',
    order: [...(h.nav_path || []), cid || 0],
  };
}

const toResult = (raw: RawSearch | null): SearchResult => ({
  total: raw?.total || 0,
  pages: raw?.pages || 0,
  hits: (raw?.hits || []).map(toHit).filter((h): h is SearchHit => !!h),
  didYouMean: raw?.did_you_mean || '',
});

/** Searches the text of one book: words and meaning both (the book's own "hybrid" search). */
export async function searchBook(host: string, token: string, q: string, page = 1, signal?: AbortSignal): Promise<SearchResult> {
  const raw = await serviceJson<RawSearch>(`${SEARCH}/books/${host}/search`, token, {
    method: 'POST',
    signal,
    body: { q, mode: 'hybrid', language: 'da', types: ['content', 'page'], page, size: 20, correct: 'suggest', rerank: true, snippets: { count: 2, length: 220, order: 'score' } },
  });
  return toResult(raw);
}

/** Compares two places in the book in reading order. */
export const byOrder = (a: { order: number[] }, b: { order: number[] }) => {
  for (let i = 0; i < Math.max(a.order.length, b.order.length); i++) {
    const d = (a.order[i] ?? -1) - (b.order[i] ?? -1);
    if (d) return d;
  }
  return 0;
};

/** Every assignment in a book, in reading order. One call per 50. */
export async function listAssignments(host: string, token: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const ask = (page: number) =>
    serviceJson<RawSearch>(`${SEARCH}/books/${host}/search`, token, {
      method: 'POST',
      signal,
      // The index needs a word; every assignment has "opgave" in its type.
      body: { q: 'opgave', mode: 'lexical', language: 'da', categories: ['assignment-exercise'], types: ['content'], page, size: 50, correct: 'off', snippets: { count: 1, length: 400, order: 'document' } },
    }).then(toResult);
  const first = await ask(1);
  const last = Math.min(first.pages, 40);
  const rest: SearchResult[] = [];
  // A few at a time, so a big book doesn't fire 15 requests at once.
  for (let p = 2; p <= last; p += 4) {
    const batch = [p, p + 1, p + 2, p + 3].filter((n) => n <= last);
    rest.push(...(await Promise.all(batch.map(ask))));
  }
  const seen = new Set<string>();
  return [first, ...rest]
    .flatMap((r) => r.hits)
    .filter((h) => {
      const key = `${h.pageId}:${h.cid}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(byOrder);
}

// ---------------------------------------------------------------- highlights and notes

export const HIGHLIGHT_COLORS = [
  { id: 'hl-yellow', name: 'Gul', hex: '#FBFB64' },
  { id: 'hl-green', name: 'Grøn', hex: '#08D981' },
  { id: 'hl-blue', name: 'Blå', hex: '#83D9FA' },
  { id: 'hl-purple', name: 'Lilla', hex: '#E4CCFF' },
  { id: 'hl-red', name: 'Orange', hex: '#FE9C2B' },
  { id: 'hl-default', name: 'Rød', hex: '#FF6698' },
] as const;
export const colorHex = (c: string) => HIGHLIGHT_COLORS.find((x) => x.id === c)?.hex ?? HIGHLIGHT_COLORS[0].hex;

/** What ibog's reader stores to find a highlight again; we fill what we can. */
export interface Recreation {
  startCID: string;
  endCID: string;
  startSelectionInnerText: string;
  endSelectionInnerText: string;
  selectedTextStartAndEndObject: { startSelectedText: string; endSelectedText: string };
  specialSelectedText: string;
  mathObject: string;
  numberofPrevSiblingsOnCIDStartNode: number;
  numberofPrevSiblingsOnCIDEndNode: number;
  numberOfSiblingsOnStartNode: number;
  numberOfSiblingsOnEndNode: number;
  totalSiblingsToCIDs: number;
  startCtypes: null;
  endCTypes: null;
  source: { startMeta: { parentTagName: string; parentIndex: number; textOffset: number }; endMeta: { parentTagName: string; parentIndex: number; textOffset: number }; text: string; id: string };
  ibkngData: {
    cid: string;
    prev20TextContent: string;
    next20TextContent: string;
    isPageNote: boolean;
    elementPath: string;
    newElementPath: string;
    prevNextTextContent: { before: string; after: string; acrossElements: boolean };
  };
}

interface RawHighlight {
  isbn: string;
  pid: number | string;
  quote?: string;
  hlcolor?: string;
  pageTitle?: string;
  breadCrumb?: string;
  /** A number, from the store. */
  timestampSortKey: string | number;
  commentText?: string | null;
  highlight?: {
    id?: string;
    quote?: string;
    hlcolor?: string;
    text?: string | null;
    createdtstamp?: number | string;
    recreationdata?: { startCID?: unknown; ibkngData?: { cid?: unknown; prev20TextContent?: string; next20TextContent?: string } };
  };
}

export interface Highlight {
  /** The store's key (timestampSortKey). */
  key: string;
  pageId: number;
  /** The element it is in, when known. */
  cid: number | null;
  quote: string;
  color: string;
  /** The note as plain text; '' for a plain highlight. */
  note: string;
  /** Up to 20 characters before and after, to tell repeated words apart. */
  before: string;
  after: string;
  pageTitle: string;
  /** "Kapitel › Afsnit", without the book's front page. */
  crumbs: string;
  createdAt: number;
}

/** A note's HTML (ibog's editor writes <p>…</p>) as plain text. */
export function noteText(html: string | null | undefined): string {
  if (!html || html === '<p></p>') return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Plain text as the HTML ibog's own note editor writes. */
export const noteHtml = (text: string) =>
  text.trim()
    ? text
        .trim()
        .split(/\n{2,}/)
        .map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`)
        .join('')
    : '';

const cidOf = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/^#?c/, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function toHighlight(raw: RawHighlight): Highlight | null {
  const pageId = Number(raw.pid);
  if (raw.timestampSortKey == null || raw.timestampSortKey === '' || !Number.isInteger(pageId)) return null;
  const h = raw.highlight || {};
  const r = h.recreationdata || {};
  return {
    key: String(raw.timestampSortKey),
    pageId,
    cid: cidOf(r.ibkngData?.cid) ?? cidOf(r.startCID),
    quote: raw.quote || h.quote || '',
    color: h.hlcolor || raw.hlcolor || 'hl-yellow',
    note: noteText(raw.commentText ?? h.text),
    before: r.ibkngData?.prev20TextContent || '',
    after: r.ibkngData?.next20TextContent || '',
    pageTitle: raw.pageTitle || '',
    crumbs: (raw.breadCrumb || '').split(' > ').slice(1).join(' › '),
    createdAt: Number(h.createdtstamp) || 0,
  };
}

/** Every highlight and note the student has in a book. */
export async function getHighlights(isbn: string, token: string, signal?: AbortSignal): Promise<Highlight[]> {
  const raw = await serviceJson<RawHighlight[]>(`${HIGHLIGHTS}/isbn/${isbn}`, token, { signal });
  return (Array.isArray(raw) ? raw : []).map(toHighlight).filter((h): h is Highlight => !!h);
}

export interface NewHighlight {
  pageId: number;
  pageTitle: string;
  /** The page's breadcrumbs, front page first. */
  crumbs: string[];
  quote: string;
  color: string;
  note: string;
  ranges: { start: null; end: null; startOffset: number; endOffset: number }[];
  recreation: Recreation;
}

/** Saves a new highlight (with a note when `note` isn't empty) the way ibog's reader does. */
export async function addHighlight(isbn: string, token: string, userId: string, h: NewHighlight): Promise<Highlight> {
  const created = Date.now();
  const body = {
    breadCrumb: h.crumbs.join(' > '),
    pageTitle: h.pageTitle,
    highlight: { id: `${created}${userId}`, createdtstamp: created, hlcolor: h.color, lang: '0', quote: h.quote, text: noteHtml(h.note), ranges: h.ranges, recreationdata: h.recreation },
  };
  const res = await serviceJson<{ status?: string; timestampSortKey?: string | number }>(`${HIGHLIGHTS}/isbn/${isbn}/pid/${h.pageId}`, token, { method: 'POST', body });
  if (res?.status !== 'success' || res.timestampSortKey == null) throw new Error('Kunne ikke gemme markeringen');
  return {
    key: String(res.timestampSortKey),
    pageId: h.pageId,
    cid: cidOf(h.recreation.ibkngData.cid),
    quote: h.quote,
    color: h.color,
    note: h.note.trim(),
    before: h.recreation.ibkngData.prev20TextContent,
    after: h.recreation.ibkngData.next20TextContent,
    pageTitle: h.pageTitle,
    crumbs: h.crumbs.slice(1).join(' › '),
    createdAt: created,
  };
}

export async function updateHighlight(isbn: string, token: string, h: Highlight): Promise<void> {
  await serviceJson(`${HIGHLIGHTS}/isbn/${isbn}/pid/${h.pageId}/key/${encodeURIComponent(h.key)}`, token, {
    method: 'PUT',
    body: { highlight: { hlcolor: h.color, quote: h.quote, text: noteHtml(h.note) } },
  });
}

export async function deleteHighlight(isbn: string, token: string, h: Highlight): Promise<void> {
  await serviceJson(`${HIGHLIGHTS}/isbn/${isbn}/pid/${h.pageId}/key/${encodeURIComponent(h.key)}`, token, { method: 'DELETE' });
}
