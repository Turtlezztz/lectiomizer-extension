import { useEffect, useSyncExternalStore } from 'react';
import { QueryClient, useMutation, useQuery, useQueryClient, type Query, type UseQueryOptions } from '@tanstack/react-query';
import { LectioHttpError, NotLoggedInError, activate, getPage, isLectioDown, postback, type PostbackOptions } from './client';
import { pageUrl } from './paths';
import { isUnreachable, loadSavedPage, savePage } from './offline';
import { useSettings } from '../settings';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: true,
      retry: (count, error) => !(error instanceof NotLoggedInError) && count < 2,
      // Run the first attempt even when the browser says it is offline, so pages
      // can fall back to their saved copy instead of waiting (same as 'online' otherwise).
      networkMode: 'offlineFirst',
    },
    // Always run, so an action tried while offline fails with a message instead of waiting forever.
    mutations: { networkMode: 'always' },
  },
});

/** A parsed Lectio page plus the reader's data. Keep `doc` for postbacks. */
export interface Loaded<T> {
  doc: Document;
  data: T;
  url: string;
  /** Set when Lectio couldn't be reached and this is the last copy we have: actions are unavailable. */
  offline?: { savedAt: number; down: boolean };
}

/** Wait this long for Lectio before showing a saved copy (only when there is one). */
const SLOW_MS = 20_000;

/** The live page, or – when Lectio can't be reached (or is very slow) – its last saved copy. */
async function fetchOrSaved(school: string, url: string): Promise<{ doc: Document; offline?: Loaded<unknown>['offline'] }> {
  const live = getPage(url);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<'slow'>((resolve) => (timer = setTimeout(() => resolve('slow'), SLOW_MS)));
  try {
    const first = await Promise.race([live, slow]);
    if (first !== 'slow') return { doc: first };
    const saved = await loadSavedPage(school, url);
    if (saved) {
      live.catch(() => {});
      return { doc: saved.doc, offline: { savedAt: saved.savedAt, down: false } };
    }
    return { doc: await live };
  } catch (error) {
    if (!isUnreachable(error)) throw error;
    const saved = await loadSavedPage(school, url);
    if (!saved) throw error;
    return { doc: saved.doc, offline: { savedAt: saved.savedAt, down: isLectioDown(error) } };
  } finally {
    clearTimeout(timer);
  }
}

export function useSchoolId(): string {
  const { settings } = useSettings();
  if (!settings.school) throw new Error('Ingen skole valgt');
  return settings.school.id;
}

export interface LectioPageOptions<T> extends Partial<UseQueryOptions<Loaded<T>>> {
  /** Runs on every live page before it is read, e.g. to choose a filter again that Lectio resets. */
  prepare?: (doc: Document, url: string) => Promise<Document>;
}

/**
 * Fetch a Lectio page (path relative to /lectio/{school}/, or absolute URL) and
 * run a reader over it. The query key is the URL, so the same page is shared.
 */
export function useLectioPage<T>(path: string | null, read: (doc: Document) => T, { prepare, ...options }: LectioPageOptions<T> = {}) {
  const school = useSchoolId();
  const url = path ? (/^https?:/.test(path) ? path : pageUrl(school, path)) : null;
  const queryKey = ['lectio', url, read.name];
  return useQuery<Loaded<T>>({
    queryKey,
    enabled: !!url,
    queryFn: async ({ client }) => {
      let fetched: Awaited<ReturnType<typeof fetchOrSaved>>;
      try {
        fetched = await fetchOrSaved(school, url!);
      } catch (error) {
        // Not a page we save, but it was loaded earlier in this tab: keep showing that.
        const earlier = isUnreachable(error) ? client.getQueryState<Loaded<T>>(queryKey) : undefined;
        if (!earlier?.data) throw error;
        return { ...earlier.data, offline: { savedAt: earlier.data.offline?.savedAt ?? earlier.dataUpdatedAt, down: isLectioDown(error) } };
      }
      const { doc: page, offline } = fetched;
      const doc = prepare && !offline ? await prepare(page, url!) : page;
      const data = read(doc);
      if (offline) return { doc, data, url: url!, offline };
      void savePage(school, url!, doc, readElevId(doc));
      return { doc, data, url: url! };
    },
    ...options,
  });
}

/**
 * Run a Lectio action (postback) against a loaded page. The resulting page is
 * read with the same reader and replaces the cached data, so the UI updates
 * from Lectio's actual response.
 */
export function useLectioAction<T>(loaded: Loaded<T> | undefined, read: (doc: Document) => T) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { element?: Element | null } & PostbackOptions) => {
      if (!loaded) throw new Error('Siden er ikke indlæst endnu');
      if (loaded.offline) throw new Error('Lectio kan ikke nås lige nu, så siden er en gemt kopi. Prøv igen, når Lectio svarer igen.');
      const { element, ...options } = input;
      const doc = element ? await activate(loaded.doc, element, options) : await postback(loaded.doc, options);
      return { doc, data: read(doc), url: loaded.url } satisfies Loaded<T>;
    },
    onSuccess: (next) => {
      client.setQueryData(['lectio', loaded!.url, read.name], next);
    },
  });
}

/** The signed-in student's elevid, read from any Lectio page (null for teachers/other users). */
export function readElevId(doc: Document): string | null {
  const meta = doc.querySelector('meta[name="msapplication-starturl"]')?.getAttribute('content') || '';
  const fromMeta = meta.match(/elevid=(\d+)/i)?.[1];
  if (fromMeta) return fromMeta;
  // Lectio's own navigation links to the student's schedule with ?elevid=… (sometimes with type=elev)
  for (const a of Array.from(doc.querySelectorAll('#s_m_mastermenu a[href], [id$="subnavigator_generic_tr"] a[href], nav a[href]'))) {
    const href = a.getAttribute('href') || '';
    const m = !/type=(?!elev\b)/i.test(href) && href.match(/elevid=(\d+)/i);
    if (m) return m[1];
  }
  return null;
}

const readAccount = (doc: Document) => ({ elevId: readElevId(doc) });

/** Who is signed in (from Forside, cached for the session). */
export function useAccount() {
  return useLectioPage('forside.aspx', readAccount, { staleTime: Infinity, gcTime: Infinity });
}

// ---------------------------------------------------------------- offline

export interface Outage {
  /** Lectio says it is down; otherwise it just couldn't be reached. */
  down: boolean;
  /** When the oldest copy on screen was fetched, or null when there is nothing to show. */
  since: number | null;
}

// Trying a page without data again clears its error, so remember which ones failed because
// Lectio is down: the banner must not blink on every retry.
const failedDown = new WeakSet<Query>();

/** On screen and either a saved copy or failed because Lectio is down. The session check has its own gate. */
function isAffected(q: Query): boolean {
  if (isLectioDown(q.state.error)) failedDown.add(q);
  else if (q.state.status !== 'pending') failedDown.delete(q);
  if (q.queryKey[0] === 'session' || q.getObserversCount() === 0) return false;
  return failedDown.has(q) || !!(q.state.data as Partial<Loaded<unknown>> | undefined)?.offline;
}

let outage: Outage | null = null;

/** What is wrong with the pages on screen, or null when they are all live. The same object until it changes. */
function currentOutage(): Outage | null {
  let next: Outage | null = null;
  for (const q of queryClient.getQueryCache().getAll()) {
    if (!isAffected(q)) continue;
    const copy = (q.state.data as Partial<Loaded<unknown>> | undefined)?.offline;
    const at = copy?.savedAt ?? (q.state.data === undefined ? null : q.state.dataUpdatedAt);
    next ??= { down: false, since: null };
    next.down ||= failedDown.has(q) || !!copy?.down;
    if (at !== null && (next.since === null || at < next.since)) next.since = at;
  }
  if (next?.down !== outage?.down || next?.since !== outage?.since) outage = next;
  return outage;
}

const subscribeCache = (onChange: () => void) => queryClient.getQueryCache().subscribe(onChange);

/**
 * Set while pages on screen are saved copies or missing because Lectio is down.
 * Meanwhile Lectio is asked for the forside when the browser is back online and
 * every 30 seconds; once it answers, the affected pages are loaded again. (One
 * request instead of all of them, and error messages stay put until then.)
 */
export function useOutage(): Outage | null {
  const school = useSchoolId();
  const current = useSyncExternalStore(subscribeCache, currentOutage, currentOutage);
  const active = current !== null;
  useEffect(() => {
    if (!active) return;
    let asking = false;
    let stopped = false;
    const retry = async () => {
      if (asking) return;
      asking = true;
      // A 500 is about the forside itself, so the other pages may still work.
      const away = await getPage(pageUrl(school, 'forside.aspx')).then(
        () => false,
        (error) => isLectioDown(error) || (isUnreachable(error) && !(error instanceof LectioHttpError)),
      );
      asking = false;
      if (!away && !stopped) void queryClient.invalidateQueries({ predicate: isAffected });
    };
    const id = setInterval(retry, 30_000);
    window.addEventListener('online', retry);
    return () => {
      stopped = true;
      clearInterval(id);
      window.removeEventListener('online', retry);
    };
  }, [active, school]);
  return current;
}
