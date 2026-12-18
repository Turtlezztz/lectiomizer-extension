// Queries and local state for iBøger: the bookshelf, one book, one page, and
// the student's favourites and where they stopped reading in each book.
import { useCallback, useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useStoredItem } from '@/features/home/personal';
import { getBook, getBookPage, getLibrary, IbogLoginError, IbogPermissionError, type BookInfo } from '@/lib/ibog/client';
import { toReaderPage } from '@/lib/ibog/render';
import { addHighlight, deleteHighlight, getHighlights, listAssignments, searchBook, updateHighlight, type Highlight, type NewHighlight } from '@/lib/ibog/services';

const retry = (count: number, error: unknown) => !(error instanceof IbogLoginError || error instanceof IbogPermissionError) && count < 2;

/** Signing in (or allowing access) happens outside the app; look again when the student comes back. */
function useRetryOnReturn(waiting: boolean, refetch: () => unknown) {
  useEffect(() => {
    if (!waiting) return;
    const again = () => document.visibilityState === 'visible' && refetch();
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [waiting, refetch]);
}

const needsStudent = (error: unknown) => error instanceof IbogLoginError || error instanceof IbogPermissionError;

export function useLibrary(enabled = true) {
  const query = useQuery({
    queryKey: ['ibog', 'library'],
    queryFn: ({ signal }) => getLibrary(signal),
    staleTime: 30 * 60_000,
    retry,
    enabled,
  });
  useRetryOnReturn(enabled && needsStudent(query.error), query.refetch);
  return query;
}

export function useBook(host: string) {
  const query = useQuery({
    queryKey: ['ibog', 'book', host],
    queryFn: ({ signal }) => getBook(host, signal),
    staleTime: 60 * 60_000,
    retry,
  });
  useRetryOnReturn(needsStudent(query.error), query.refetch);
  return query;
}

export function useBookPage(host: string, id: number | null, enabled = true) {
  return useQuery({
    queryKey: ['ibog', 'page', host, id],
    queryFn: async ({ signal }) => toReaderPage(await getBookPage(host, id!, signal), host, id!),
    enabled: enabled && !!id,
    staleTime: 60 * 60_000,
    retry,
  });
}

// ---------------------------------------------------------------- the book's own services

/** Searches inside a book through its search index (one call per search). */
export function useBookSearch(book: BookInfo | undefined, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['ibog', 'search', book?.host, q],
    queryFn: ({ signal }) => searchBook(book!.host, book!.token, q, 1, signal),
    enabled: !!book?.token && q.length >= 2,
    staleTime: 60 * 60_000,
    placeholderData: keepPreviousData,
    retry,
  });
}

/** All of a book's assignments; fetched once, when first shown. */
export function useAssignments(book: BookInfo | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['ibog', 'assignments', book?.host],
    queryFn: ({ signal }) => listAssignments(book!.host, book!.token, signal),
    enabled: enabled && !!book?.token,
    staleTime: 12 * 60 * 60_000,
    gcTime: 12 * 60 * 60_000,
    retry,
  });
}

const NO_HIGHLIGHTS: Highlight[] = [];

/** The student's highlights and notes in a book (one call per book), and ways to change them. */
export function useHighlights(book: BookInfo | undefined) {
  const client = useQueryClient();
  const key = ['ibog', 'highlights', book?.isbn];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getHighlights(book!.isbn, book!.token, signal),
    enabled: !!book?.token && !!book.isbn,
    staleTime: 10 * 60_000,
    retry,
  });
  const set = (fn: (list: Highlight[]) => Highlight[]) => client.setQueryData<Highlight[]>(key, (list) => fn(list ?? []));

  const add = useMutation({
    mutationFn: (h: NewHighlight) => addHighlight(book!.isbn, book!.token, book!.userId, h),
    onSuccess: (h) => set((list) => [...list, h]),
  });
  const update = useMutation({
    mutationFn: (h: Highlight) => updateHighlight(book!.isbn, book!.token, h),
    onMutate: (h) => {
      const before = client.getQueryData<Highlight[]>(key);
      set((list) => list.map((x) => (x.key === h.key ? h : x)));
      return before;
    },
    onError: (_e, _h, before) => client.setQueryData(key, before),
  });
  const remove = useMutation({
    mutationFn: (h: Highlight) => deleteHighlight(book!.isbn, book!.token, h),
    onMutate: (h) => {
      const before = client.getQueryData<Highlight[]>(key);
      set((list) => list.filter((x) => x.key !== h.key));
      return before;
    },
    onError: (_e, _h, before) => client.setQueryData(key, before),
  });
  return { highlights: query.data ?? NO_HIGHLIGHTS, query, add, update, remove };
}

// ---------------------------------------------------------------- reader settings

export interface ReaderSettings {
  font: 'sans' | 'serif' | 'readable';
  /** px */
  size: number;
  leading: number;
  width: 'narrow' | 'normal' | 'wide';
  /** speechSynthesis voiceURI; '' picks a Danish voice. */
  voice: string;
  rate: number;
}

export const DEFAULT_SETTINGS: ReaderSettings = { font: 'sans', size: 16, leading: 1.7, width: 'normal', voice: '', rate: 1 };
const FONTS = ['sans', 'serif', 'readable'];
const WIDTHS = ['narrow', 'normal', 'wide'];
const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);

export const cleanSettings = (s: Partial<ReaderSettings>): ReaderSettings => {
  if (!s || typeof s !== 'object') return DEFAULT_SETTINGS;
  const clean: ReaderSettings = {
    font: FONTS.includes(s.font as string) ? s.font! : 'sans',
    size: clamp(s.size, 13, 26, 16),
    leading: clamp(s.leading, 1.3, 2.2, 1.7),
    width: WIDTHS.includes(s.width as string) ? s.width! : 'normal',
    voice: typeof s.voice === 'string' ? s.voice : '',
    rate: clamp(s.rate, 0.5, 2, 1),
  };
  return (Object.keys(clean) as (keyof ReaderSettings)[]).every((k) => clean[k] === s[k]) ? (s as ReaderSettings) : clean;
};

export function useReaderSettings() {
  const [settings, update] = useStoredItem<ReaderSettings>('ibog-reader-settings', DEFAULT_SETTINGS, cleanSettings);
  const change = useCallback((patch: Partial<ReaderSettings>) => update((s) => ({ ...s, ...patch })), [update]);
  return { settings, change };
}

// ---------------------------------------------------------------- favourites and progress

const NO_FAVORITES: string[] = [];
const cleanFavorites = (list: string[]) => (Array.isArray(list) ? list.filter((h) => typeof h === 'string') : NO_FAVORITES);

/** Favourite books by host, newest first. */
export function useFavorites() {
  const [favorites, update] = useStoredItem('ibog-favorites', NO_FAVORITES, cleanFavorites);
  const toggle = useCallback((host: string) => update((list) => (list.includes(host) ? list.filter((h) => h !== host) : [host, ...list])), [update]);
  return { favorites, toggle };
}

export interface Progress {
  page: number;
  title: string;
  at: number;
}
type ProgressMap = Record<string, Progress>;
const NO_PROGRESS: ProgressMap = {};
/** Keeps the 30 books read most recently. */
export const cleanProgress = (map: ProgressMap): ProgressMap => {
  if (!map || typeof map !== 'object') return NO_PROGRESS;
  const entries = Object.entries(map).filter(([, p]) => p && typeof p.page === 'number' && typeof p.at === 'number');
  if (entries.length <= 30 && entries.length === Object.keys(map).length) return map;
  return Object.fromEntries(entries.sort(([, a], [, b]) => b.at - a.at).slice(0, 30));
};

export function useProgress() {
  const [progress, update] = useStoredItem('ibog-progress', NO_PROGRESS, cleanProgress);
  const remember = useCallback(
    (host: string, page: number, title: string) =>
      update((map) => (map[host]?.page === page ? map : cleanProgress({ ...map, [host]: { page, title, at: Date.now() } }))),
    [update],
  );
  return { progress, remember };
}
