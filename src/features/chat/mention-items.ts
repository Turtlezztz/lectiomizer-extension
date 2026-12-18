// What the @ menu in the chat offers: the student's coming lessons and
// assignments, fixed pages (fravær, karakterer …), recent messages and iBøger,
// each with the id the assistant's tools take (see lib/agent/mentions.ts).
import type { Mention } from '@/lib/agent/mentions';
import type { AssignmentItem } from '@/features/assignments/model';
import type { Lesson } from '@/features/schedule/lessons';
import type { MessageRow } from '@/features/messages/types';
import type { IBook } from '@/lib/ibog/client';
import { fold, threadIdOf } from '@/features/messages/model';
import { fmtTime, relativeDay } from '@/lib/format';

export type MentionGroup = 'pages' | 'lessons' | 'assignments' | 'messages' | 'books';

export interface MentionItem extends Mention {
  key: string;
  group: MentionGroup;
  /** The grey line under the label. */
  detail: string;
  /** Folded text the query is matched against. */
  search: string;
}

export const GROUPS: Array<{ id: MentionGroup; title: string; words: string }> = [
  { id: 'lessons', title: 'Skema', words: 'skema lektion modul time' },
  { id: 'assignments', title: 'Opgaver', words: 'opgaver aflevering' },
  { id: 'pages', title: 'Fravær, karakterer og mere', words: '' },
  { id: 'messages', title: 'Beskeder', words: 'beskeder besked' },
  { id: 'books', title: 'iBøger', words: 'iboger bog boger' },
];

const WEEKDAYS = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const shortDate = (d: Date) => `${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
const param = (href: string | null | undefined, key: string) => {
  try {
    return href ? new URL(href, 'https://www.lectio.dk/').searchParams.get(key) : null;
  } catch {
    return null;
  }
};
const item = (group: MentionGroup, m: Omit<MentionItem, 'group' | 'search' | 'key'>, extra = ''): MentionItem => ({
  ...m,
  group,
  key: `${group}:${m.ref}`,
  search: fold(`${m.label} ${m.detail} ${extra}`),
});

export const PAGE_ITEMS: MentionItem[] = [
  item('pages', { kind: 'page', label: 'Fravær', detail: 'Dit fravær og manglende fraværsårsager', ref: 'læs med get_absence' }),
  item('pages', { kind: 'page', label: 'Karakterer', detail: 'Dine karakterer og beviser', ref: 'læs med get_grades' }),
  item('pages', { kind: 'page', label: 'Lektier', detail: 'Lektieoversigten', ref: 'læs med read_page (material_lektieoversigt.aspx)' }),
  item('pages', { kind: 'page', label: 'Overblik', detail: 'Forsiden: i dag, frister og beskeder', ref: 'læs med get_overview' }, 'forside'),
];

/** Lessons from now and a week ahead (not ones already over, nor private appointments). */
export function lessonItems(lessons: Lesson[], now = new Date()): MentionItem[] {
  const until = now.getTime() + 8 * 24 * 60 * 60_000;
  const seen = new Set<string>();
  return lessons
    .filter((l) => !l.private && l.endDate.getTime() > now.getTime() && l.startDate.getTime() < until)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
    .flatMap((l) => {
      const absid = param(l.href, 'absid');
      if (!absid || seen.has(absid)) return [];
      seen.add(absid);
      const name = (l.group ? l.heading : l.subject || l.heading) || 'Lektion';
      const time = `${fmtTime(l.startDate)}–${fmtTime(l.endDate)}`;
      const status = l.status === 'cancelled' ? 'aflyst' : l.status === 'changed' ? 'ændret' : '';
      return [
        item(
          'lessons',
          {
            kind: 'lesson',
            label: `${name} ${shortDate(l.startDate)} ${fmtTime(l.startDate)}`,
            detail: [`${relativeDay(l.startDate, now)} ${time}`, l.hold, l.rooms.join(', '), status, l.hasHomework && 'lektier'].filter(Boolean).join(' · '),
            ref: `lektion-id ${absid} (get_lesson), ${shortDate(l.startDate)} ${time}${l.hold ? `, ${l.hold}` : ''}`,
          },
          `${l.name} ${l.teachers.join(' ')}`,
        ),
      ];
    });
}

/** Assignments not handed in, soonest first, then the rest, newest first. */
export function assignmentItems(assignments: AssignmentItem[], now = new Date()): MentionItem[] {
  const t = now.getTime();
  const open = (a: AssignmentItem) => a.statusKind !== 'delivered' && (a.deadline?.getTime() ?? Infinity) >= t;
  const time = (a: AssignmentItem) => a.deadline?.getTime() ?? 0;
  const sorted = [...assignments.filter(open).sort((a, b) => time(a) - time(b)), ...assignments.filter((a) => !open(a)).sort((a, b) => time(b) - time(a))];
  return sorted.flatMap((a) => {
    const id = param(a.href, 'exerciseid');
    if (!id) return [];
    const due = a.deadline ? `frist ${relativeDay(a.deadline, now)} ${fmtTime(a.deadline)}` : a.deadlineText;
    return [item('assignments', { kind: 'assignment', label: a.title.replace(/\s+/g, ' ').trim() || 'Opgave', detail: [a.hold, due, a.status].filter(Boolean).join(' · '), ref: `opgave-id ${id} (get_assignment)${a.hold ? `, ${a.hold}` : ''}` })];
  });
}

export function messageItems(rows: MessageRow[]): MentionItem[] {
  return rows.flatMap((m, i) => {
    const id = threadIdOf(m, i);
    if (/^row\d+$/.test(id)) return [];
    return [item('messages', { kind: 'message', label: m.subject.replace(/\s+/g, ' ').trim() || 'Besked', detail: [m.sender, m.changed].filter(Boolean).join(' · '), ref: `besked-id ${id} (read_message)` }, m.recipients)];
  });
}

export function bookItems(books: IBook[]): MentionItem[] {
  return books.map((b) => item('books', { kind: 'ibook', label: b.title.replace(/\s+/g, ' ').trim(), detail: [b.subjects.join(', '), b.publisher].filter(Boolean).join(' · '), ref: `host ${b.host} (get_book)` }));
}

const FIRST = 4;
const MATCHES = 6;

/**
 * What the menu shows for a query: without one, the first few of each group;
 * with one, the items whose words all match, labels that start with it first.
 * A query that names a group ("@opgaver") shows that group.
 */
export function filterItems(items: MentionItem[], query: string): Array<{ group: (typeof GROUPS)[number]; items: MentionItem[] }> {
  const q = fold(query);
  const words = q.split(' ').filter(Boolean);
  return GROUPS.map((group) => {
    const own = items.filter((i) => i.group === group.id);
    if (!q) return { group, items: own.slice(0, FIRST) };
    const named = q.length > 2 && fold(group.words).split(' ').some((w) => w.startsWith(q));
    if (named) return { group, items: own.slice(0, 8) };
    const hits = own.filter((i) => words.every((w) => i.search.includes(w)));
    const starts = (i: MentionItem) => (fold(i.label).startsWith(q) ? 0 : 1);
    return { group, items: hits.sort((a, b) => starts(a) - starts(b)).slice(0, MATCHES) };
  }).filter((g) => g.items.length);
}
