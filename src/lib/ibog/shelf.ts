// Searching and ordering the student's iBøger (pure, so it can be tested).
import type { IBook } from './client';

const fold = (s: string) => s.toLocaleLowerCase('da').normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** What a book is found by: title, subjects, publisher, kind, level and ISBN. */
const haystack = (b: IBook) => fold([b.title, ...b.subjects, b.publisher, ...b.kinds, ...b.educations, b.levels.map((l) => `${l}-niveau`).join(' '), b.isbn].join(' '));

/**
 * Books matching every word of `query` (and `subject`, when set). Those with
 * more of the words in the title come first, then favourites, then titles that
 * start with the first word; otherwise the shelf's order.
 */
export function searchBooks(books: IBook[], query: string, favorites: string[] = [], subject = ''): IBook[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const fav = new Set(favorites);
  const hits: { b: IBook; i: number; inTitle: number; fav: number; starts: number }[] = [];
  books.forEach((b, i) => {
    if (subject && !b.subjects.includes(subject)) return;
    const hay = haystack(b);
    if (!words.every((w) => hay.includes(w))) return;
    const title = fold(b.title);
    hits.push({ b, i, inTitle: words.filter((w) => title.includes(w)).length, fav: fav.has(b.host) ? 1 : 0, starts: words.length && title.startsWith(words[0]) ? 1 : 0 });
  });
  return hits.sort((x, y) => y.inTitle - x.inTitle || y.fav - x.fav || y.starts - x.starts || x.i - y.i).map((x) => x.b);
}

/** Every subject on the shelf, alphabetically. */
export function subjectsOf(books: IBook[]): string[] {
  return [...new Set(books.flatMap((b) => b.subjects))].sort((a, b) => a.localeCompare(b, 'da'));
}
