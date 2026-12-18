// @ mentions in the chat: finding the open @, what the model reads, and what the menu offers.
import { describe, expect, it } from 'vitest';
import { mentionQuery, mentionsIn, splitMentions, withMentions, type Mention } from '@/lib/agent/mentions';
import { inputFromTurns } from '@/lib/agent/agent';
import { PAGE_ITEMS, assignmentItems, filterItems, lessonItems } from '@/features/chat/mention-items';
import type { Lesson } from '@/features/schedule/lessons';
import type { AssignmentItem } from '@/features/assignments/model';

const task: Mention = { kind: 'assignment', label: 'Novelleanalyse', ref: 'opgave-id 42 (get_assignment)' };

describe('mentionQuery', () => {
  it('finds the @ at the caret, also with spaces in the query', () => {
    expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQuery('hvad med @dansk afl', 19)).toEqual({ start: 9, query: 'dansk afl' });
  });
  it('ignores e-mail addresses, new lines and finished mentions', () => {
    expect(mentionQuery('mail a@b.dk', 11)).toBeNull();
    expect(mentionQuery('@dansk\nnoget', 12)).toBeNull();
    expect(mentionQuery('@Novelleanalyse  og så', 22)).toBeNull();
  });
});

describe('mentions in a question', () => {
  it('keeps only the mentions still in the text, once each', () => {
    const gone: Mention = { kind: 'page', label: 'Fravær', ref: 'læs med get_absence' };
    expect(mentionsIn('Hjælp med @Novelleanalyse', [task, gone, task])).toEqual([task]);
  });
  it('gives the model the ids', () => {
    const text = withMentions('Hjælp med @Novelleanalyse', [task]);
    expect(text).toContain('Hjælp med @Novelleanalyse');
    expect(text).toContain('@Novelleanalyse: opgave, opgave-id 42 (get_assignment)');
    expect(withMentions('Hej')).toBe('Hej');
  });
  it('keeps them in saved conversations', () => {
    const input = inputFromTurns([{ role: 'user', text: 'Om @Novelleanalyse', mentions: [task] }]);
    expect(input[0].content).toContain('opgave-id 42');
  });
  it('marks them in the sent text', () => {
    expect(splitMentions('Om @Novelleanalyse i dag', [task])).toEqual([{ text: 'Om ' }, { text: '@Novelleanalyse', mention: task }, { text: ' i dag' }]);
  });
});

describe('menu items', () => {
  const now = new Date(2026, 11, 18, 9, 0);
  const lesson = (start: Date, absid: string, extra: Partial<Lesson> = {}) =>
    ({
      id: absid, start: '', end: '', status: 'normal', title: '', holds: ['3a Da'], teachers: ['abc'], rooms: ['12'], details: '', href: `https://www.lectio.dk/lectio/1/aktivitet/aktivitetforside2.aspx?absid=${absid}`,
      startDate: start, endDate: new Date(start.getTime() + 90 * 60_000), day: '', startMin: 0, endMin: 0, hold: '3a Da', subject: 'Dansk', name: '3a Da', heading: '3a Da', group: '',
      homeworkText: '', noteText: '', hasHomework: false, hasNote: false, ...extra,
    }) as Lesson;

  it('offers coming lessons with their lesson id', () => {
    const items = lessonItems([lesson(new Date(2026, 11, 18, 10, 0), '7'), lesson(new Date(2026, 11, 17, 10, 0), '6'), lesson(new Date(2026, 11, 19, 8, 0), '8', { private: true })], now);
    expect(items.map((i) => i.label)).toEqual(['Dansk fre 18/12 10:00']);
    expect(items[0].ref).toContain('lektion-id 7 (get_lesson)');
  });

  it('puts open assignments first, soonest first', () => {
    const a = (title: string, id: string, deadline: Date, statusKind: AssignmentItem['statusKind'] = 'waiting') =>
      ({ title, href: `ElevAflevering.aspx?exerciseid=${id}`, hold: '3a Da', deadline, deadlineText: '', statusKind, status: '' }) as AssignmentItem;
    const items = assignmentItems([a('Gammel', '1', new Date(2026, 10, 1), 'delivered'), a('Senere', '2', new Date(2027, 0, 9)), a('Snart', '3', new Date(2026, 11, 20))], now);
    expect(items.map((i) => i.label)).toEqual(['Snart', 'Senere', 'Gammel']);
  });

  it('filters by words, and by a group name', () => {
    const items = [...PAGE_ITEMS, ...lessonItems([lesson(new Date(2026, 11, 18, 10, 0), '7')], now)];
    expect(filterItems(items, 'karak').flatMap((g) => g.items.map((i) => i.label))).toEqual(['Karakterer']);
    expect(filterItems(items, 'fravær')[0].items[0].label).toBe('Fravær');
    expect(filterItems(items, 'skema').map((g) => g.group.id)).toEqual(['lessons']);
    expect(filterItems(items, 'dansk').flatMap((g) => g.items.map((i) => i.label))).toEqual(['Dansk fre 18/12 10:00']);
  });
});
