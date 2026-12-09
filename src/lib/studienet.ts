// "Relateret på studienet.dk": articles on studienet.dk about what a lesson,
// assignment or book page is about, found with the site's own search
// (/api/content/s, the JSON behind https://www.studienet.dk/s?q=…).
// The search needs no login. studienet.dk sits behind Cloudflare, which turns
// away clients that aren't a browser, so it is only asked from the extension.

import { extApi, isExtension } from '@/lib/storage';
import { http } from '@/lib/http';
import { STUDIENET_HOME, STUDIENET_ORIGINS } from './studienet-origins';

export { STUDIENET_HOME, STUDIENET_ORIGINS };

// ---------------------------------------------------------------- permission

export async function hasStudienetAccess(): Promise<boolean> {
  if (!isExtension) return false;
  try {
    return await extApi.permissions.contains({ origins: STUDIENET_ORIGINS });
  } catch {
    return false;
  }
}

/** Must be called in a click handler, before any await. */
export function requestStudienetAccess(): Promise<boolean> {
  if (!isExtension) return Promise.resolve(false);
  try {
    return Promise.resolve(extApi.permissions.request({ origins: STUDIENET_ORIGINS })).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

// ---------------------------------------------------------------- subjects

// studienet's subject filters (?category=<id>), by Lectio's subject code in hold names.
const CATEGORY_BY_CODE: Record<string, number> = {
  af: 1, ap: 159, bk: 27, bi: 2, bt: 174, da: 4, dho: 161, en: 6, fi: 9, fy: 11, hi: 13, ih: 178, id: 14, if: 15,
  ip: 144, ke: 16, ks: 176, ma: 17, me: 28, mu: 18, ng: 12, nv: 172, nf: 175, ol: 19, ps: 26, re: 20, sa: 21,
  sop: 177, sp: 22, sro: 173, srp: 154, sso: 167, tk: 149, te: 23, ty: 24, vi: 143, 'eø': 143,
};

// …and by name, for the student's own subject names and books' subjects.
const CATEGORY_BY_NAME: Record<string, number> = {
  afsætning: 1, billedkunst: 27, biologi: 2, bioteknologi: 174, dansk: 4, engelsk: 6, filosofi: 9, fysik: 11,
  historie: 13, idéhistorie: 178, idræt: 14, informatik: 15, 'international økonomi': 144, kemi: 16,
  matematik: 17, mediefag: 28, musik: 18, naturgeografi: 12, geografi: 12, 'naturvidenskabeligt grundforløb': 172,
  oldtidskundskab: 19, psykologi: 26, religion: 20, samfundsfag: 21, spansk: 22, teknikfag: 149,
  teknologi: 23, tysk: 24, virksomhedsøkonomi: 143, erhvervsøkonomi: 143, kulturforståelse: 176,
};

/**
 * studienet's subject filter for a hold ("3a Hi" → Historie) or a subject name
 * ("Matematik A" → Matematik), else null (search all subjects).
 */
export function studienetCategory(...names: Array<string | null | undefined>): number | null {
  for (const raw of names) {
    const name = (raw || '').trim().toLocaleLowerCase('da');
    if (!name) continue;
    const parts = name.split(/\s+/);
    // "3a hi", "1x ma a", "hi"
    for (const code of parts.length > 1 ? [parts[1], parts[0]] : [parts[0]]) {
      if (code in CATEGORY_BY_CODE) return CATEGORY_BY_CODE[code];
    }
    const plain = name.replace(/\s+[abc]$/, '');
    if (plain in CATEGORY_BY_NAME) return CATEGORY_BY_NAME[plain];
    for (const [key, id] of Object.entries(CATEGORY_BY_NAME)) if (name.startsWith(key)) return id;
  }
  return null;
}

// ---------------------------------------------------------------- what to search for

// Words that say what kind of module it is, not what it is about.
const GENERIC = new Set(
  (
    'modul moduler lektion lektioner time timer prøve prøven test quiz opgave opgaver opgaven aflevering afleveringer afleveringsopgave ' +
    'ugeopgave skriveøvelse skrivedag skriftlig skriftligt mundtlig mundtligt intro introduktion opstart opsamling repetition gennemgang ' +
    'fortsat fortsættelse forts fremlæggelse fremlæggelser præsentation præsentationer eksamen terminsprøve terminsprøven årsprøve ' +
    'arbejde arbejdet gruppearbejde projektarbejde selvstudie studietid lektiecafé lektiecafe aflyst vikar fravær ekskursion tur ' +
    'del kapitel kap side sider uge forløb forløbet emne emnet projekt noter evaluering feedback vejledning holdtime klassens ' +
    'indledning forord indhold forside resumé sammenfatning opsummering litteratur litteraturliste kilder kildeliste ordliste register ' +
    'øvelser træning tjek quizzer bilag links video videoer facit løsninger ' +
    'introforløb grundforløb fagdag fagdage temadag ingen intet andet øvrigt diverse besked info information lektier lektie ' +
    'dansk matematik engelsk fysik kemi biologi historie samfundsfag religion tysk spansk fransk idræt musik psykologi filosofi'
  ).split(' '),
);
// Small words that don't make a search on their own.
const STOP = new Set('og i om af til på med en et den det de der for fra som at er ved hvad hvordan hvorfor vs mv osv the a an of and in on to'.split(' '));
// …of which these are dropped where a title starts or ends with them ("Opgave om X" → "X"). Articles stay ("Den kolde krig").
const EDGE = new Set('og i om af til på med for fra som at er ved vs mv osv of and in on to'.split(' '));

const bare = (w: string) => w.toLocaleLowerCase('da').replace(/[.,!?]+$/, '');

/**
 * A search for studienet from a title ("Modul 3: Den franske revolution" →
 * "Den franske revolution"), or null when the title only says what kind of
 * module it is ("Modul 3", "Prøve", "Lektiecafé").
 */
export function studienetQuery(title: string | null | undefined, holds: string[] = []): string | null {
  const holdWords = new Set(holds.flatMap((h) => h.toLocaleLowerCase('da').split(/\s+/)));
  const text = (title || '')
    .normalize('NFC')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/g, ' ') // dates
    .replace(/[|:;–—•·"“”()[\]{}#*_/\\]+/g, ' ')
    .replace(/(?<![\p{L}\d])-|-(?![\p{L}\d])/gu, ' ');
  const kept = text.split(/\s+/).filter((w) => {
    const lw = bare(w);
    if (!lw || /^\d+[.)]?$/.test(lw) || /^[ivx]+$/.test(lw)) return false; // "3", "2.", "II"
    return !holdWords.has(lw) && !GENERIC.has(lw);
  });
  if (!kept.some((w) => !STOP.has(bare(w)) && /\p{L}{3,}/u.test(w))) return null;
  // Drop small words left at the ends ("om Romantikken" → "Romantikken").
  while (kept.length && EDGE.has(bare(kept[0]))) kept.shift();
  while (kept.length && EDGE.has(bare(kept[kept.length - 1]))) kept.pop();
  const q = kept.join(' ').replace(/[.,!?]+$/, '').trim();
  return q.length >= 3 ? q.slice(0, 80) : null;
}

/** The first title among `topics` that makes a search. */
export function firstStudienetQuery(topics: Array<string | null | undefined>, holds: string[] = []): string | null {
  for (const t of topics) {
    const q = studienetQuery(t, holds);
    if (q) return q;
  }
  return null;
}

// ---------------------------------------------------------------- search

export interface StudienetArticle {
  title: string;
  url: string;
  /** Kompendium, Noter, Analysehjælp … (or "Opgave" for students' papers). */
  kind: string;
  subject: string;
  description: string;
}

export interface StudienetResults {
  query: string;
  total: number;
  articles: StudienetArticle[];
  /** The search on studienet.dk itself. */
  searchUrl: string;
}

/** The search page on studienet.dk; works without the permission. */
export function studienetSearchUrl(query: string, category?: number | null): string {
  const params = new URLSearchParams({ q: query });
  if (category) params.set('category', String(category));
  return `${STUDIENET_HOME}/s?${params}`;
}

interface RawResult {
  title?: string;
  uri?: string;
  category?: string;
  productType?: string | null;
  description?: string;
  type?: string;
}

/** Search studienet. Without a subject, results from "Andre fag" (other educations) are left out. */
export async function searchStudienet(query: string, category: number | null, signal?: AbortSignal, limit = 5): Promise<StudienetResults> {
  const params = new URLSearchParams({ q: query });
  if (category) params.set('category', String(category));
  const res = await http(`${STUDIENET_HOME}/api/content/s?${params}`, { credentials: 'omit', signal, headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`studienet.dk svarede ${res.status}`);
  const json = (await res.json()) as { bucket?: { results?: RawResult[]; total?: number } };
  const seen = new Set<string>();
  const articles: StudienetArticle[] = [];
  for (const r of json.bucket?.results ?? []) {
    if (!r.uri || !r.title || seen.has(r.uri)) continue;
    if (!category && /^andre fag$/i.test(r.category || '')) continue;
    seen.add(r.uri);
    articles.push({
      title: r.title.trim(),
      url: new URL(r.uri, STUDIENET_HOME).href,
      kind: r.productType || (r.type === 'Paper' ? 'Opgave' : ''),
      subject: r.category || '',
      description: (r.description || '').replace(/<[^>]+>/g, '').trim(),
    });
    if (articles.length >= limit) break;
  }
  return { query, total: json.bucket?.total ?? articles.length, articles, searchUrl: studienetSearchUrl(query, category) };
}
