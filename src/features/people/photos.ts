// Photos for everyone at the school. Lectio has no single list with pictures,
// but every class has "Alm. m/billeder" (subnav/members.aspx?klasseid=…&
// reporttype=withpics) with its students and teachers. One request per class
// covers nearly the whole school. Anyone not on a class list (new classes
// Lectio hides, teachers without a class) falls back to their context card,
// fetched only once their row is on screen. Both lists are kept for a week
// (see lib/photo-cache), so reopening the app needs no requests at all.
import { useQuery } from '@tanstack/react-query';
import { getPage } from '@/lib/lectio/client';
import { pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { readTeamMembers } from '@/lib/lectio/readers/teams.js';
import { readProfile } from '@/lib/lectio/readers/profile.js';
import { PHOTO_MAX_AGE, prunePhotoCache, readStored, writeStored } from '@/lib/photo-cache';
import { cardIdOf, limiter, pool, type DirectoryKind } from './directory';

export { useSeen } from '@/lib/use-seen';

export const CLASSES_PATH = 'FindSkema.aspx?type=stamklasse';
export const classMembersPath = (id: string) => `subnav/members.aspx?klasseid=${encodeURIComponent(id)}&showstudents=1&showteachers=1&reporttype=withpics`;

/** Class ids from FindSkema.aspx?type=stamklasse (links to SkemaNy.aspx?type=stamklasse&klasseid=…). */
export function readClassIds(doc: Document): string[] {
  const ids = new Set<string>();
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href*="klasseid=" i]')) {
    try {
      const url = new URL(a.href);
      if (!/\/skemany\.aspx$/i.test(url.pathname)) continue;
      const id = url.searchParams.get('klasseid');
      if (id) ids.add(id);
    } catch {
      /* not a URL */
    }
  }
  return [...ids];
}

/** "elev:123" / "laerer:456" → photo URL (Lectio's thumbnail). */
export type PhotoIndex = Map<string, string>;
export const photoKey = (kind: DirectoryKind, id: string) => `${kind}:${id}`;

async function fetchPhotoIndex(school: string): Promise<PhotoIndex> {
  const ids = readClassIds(await getPage(pageUrl(school, CLASSES_PATH)));
  const index: PhotoIndex = new Map();
  const pages = await pool(ids, 4, async (id) => readTeamMembers(await getPage(pageUrl(school, classMembersPath(id)))));
  for (const page of pages) {
    if (page.status !== 'fulfilled') continue;
    for (const m of [...page.value.teachers, ...page.value.students]) if (m.photo && !index.has(photoKey(m.kind, m.id))) index.set(photoKey(m.kind, m.id), m.photo);
  }
  return index;
}

/** The school's photo list: the stored one while it is under a week old, else fetched (and stored). */
export async function loadPhotoIndex(school: string): Promise<PhotoIndex> {
  prunePhotoCache().catch(() => {});
  const stored = await readStored<Record<string, string>>(`index:${school}`);
  if (stored) return new Map(Object.entries(stored));
  const index = await fetchPhotoIndex(school);
  if (index.size) await writeStored(`index:${school}`, Object.fromEntries(index));
  return index;
}

export function usePhotoIndex(enabled = true) {
  const school = useSchoolId();
  return useQuery({
    enabled,
    queryKey: ['lectio-photo-index', school],
    queryFn: () => loadPhotoIndex(school),
    staleTime: PHOTO_MAX_AGE,
    gcTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

// Context cards one by one are slow; keep Lectio from seeing a burst.
const cards = limiter(3);

/**
 * Photo from a context card (S…, T… or U…), kept for a week. `null` when they
 * have none (that is remembered too, so we don't ask again).
 */
export async function cardPhoto(school: string, cardId: string): Promise<string | null> {
  const key = `card:${school}:${cardId}`;
  const stored = await readStored<{ photo: string | null }>(key);
  if (stored) return stored.photo;
  return cards(async () => {
    const doc = await getPage(pageUrl(school, `contextcard/contextcard.aspx?lectiocontextcard=${encodeURIComponent(cardId)}`));
    const photo = (readProfile as (d: Document, u: string) => { photo: string | null })(doc, doc.URL)?.photo ?? null;
    await writeStored(key, { photo });
    return photo;
  });
}

/**
 * A student's or teacher's photo: from the class lists, or (when they are not
 * on one) from their context card once `visible`. Undefined while unknown.
 */
export function usePersonPhoto(kind: DirectoryKind, id: string, visible: boolean): string | null | undefined {
  const school = useSchoolId();
  const index = usePhotoIndex();
  const fromIndex = index.data?.get(photoKey(kind, id));
  const cardId = cardIdOf(kind, id);
  const needCard = visible && !!cardId && !fromIndex && (index.isSuccess || index.isError);
  const card = useQuery({
    enabled: needCard,
    queryKey: ['lectio-photo', school, cardId],
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => cardPhoto(school, cardId),
  });
  return fromIndex ?? card.data;
}
