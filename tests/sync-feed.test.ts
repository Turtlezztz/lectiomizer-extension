import { describe, expect, it } from 'vitest';
import { buildFeed, feedDeadlines, feedUrl, newSecret, webcalUrl } from '@/lib/sync/feed';
import { weeksFrom } from '@/lib/lectio/readers/schedule.js';

const now = new Date(2026, 9, 5, 12).getTime(); // Monday 5 October 2026
const weeks = (count: number, fill: (dates: string[], i: number) => object = () => ({})) =>
  weeksFrom(new Date(now), count).map((w: { dates: string[] }, i: number) => ({ dates: w.dates, lessons: [], ...fill(w.dates, i) }));
const lesson = (id: string, date: string, status = 'normal') => ({ id, start: `${date}T08:15`, end: `${date}T09:45`, status, holds: ['3a Ma'] });
const prefs = { weeks: 2, cancelled: true, deadlines: false };

describe('calendar link feed', () => {
  it('makes 43-character base64url secrets', () => {
    const a = newSecret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSecret()).not.toBe(a);
    expect(feedUrl(a)).toBe(`https://lectiomizer.turtlezz.dk/v1/feed/${a}.ics`);
    expect(webcalUrl(a)).toBe(`webcal://lectiomizer.turtlezz.dk/v1/feed/${a}.ics`);
  });

  it('builds a calendar of the wanted weeks only', () => {
    const read = weeks(3, (dates) => ({ lessons: [lesson(`absid:${dates[0]}`, dates[0])] }));
    const built = buildFeed(read, prefs, null, now);
    if ('problem' in built) throw new Error(built.problem);
    expect(built.lessons).toBe(2);
    expect(built.weeks).toBe(2);
    expect(built.ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(built.ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('does not upload when a wanted week failed, so it never drops from the calendar', () => {
    const read = weeks(2, (_, i) => (i === 1 ? { error: 'nope', lessons: undefined } : {}));
    expect(buildFeed(read, prefs, null, now)).toEqual({ problem: expect.stringContaining('1 uge kunne ikke læses') });
    expect(buildFeed(read.slice(0, 1), prefs, null, now)).toHaveProperty('problem');
  });

  it('leaves out cancelled lessons when asked', () => {
    const [first] = weeks(1);
    const read = [{ ...first, lessons: [lesson('a', first.dates[0]), lesson('b', first.dates[1], 'cancelled')] }];
    const built = buildFeed(read, { ...prefs, weeks: 1, cancelled: false }, null, now);
    expect('lessons' in built && built.lessons).toBe(1);
  });

  it('adds deadlines still to hand in, and waits when the assignments could not be read', () => {
    const items = [
      { id: '1', title: 'Rapport', href: 'https://www.lectio.dk/lectio/1/ElevAflevering.aspx?exerciseid=1', deadline: new Date(now + 86_400_000).toISOString(), delivered: false, description: '3a Fy · Frist: 6/10' },
      { id: '2', title: 'Afleveret', href: '', deadline: new Date(now + 86_400_000).toISOString(), delivered: true },
      { id: '3', title: 'Gammel', href: '', deadline: new Date(now - 86_400_000).toISOString(), delivered: false },
    ];
    expect(feedDeadlines(items, now).map((d) => d.id)).toEqual(['1']);
    const built = buildFeed(weeks(2), { ...prefs, deadlines: true }, items, now);
    if ('problem' in built) throw new Error(built.problem);
    expect(built.deadlines).toBe(1);
    expect(built.ics.replace(/\r\n /g, '')).toContain('DESCRIPTION:3a Fy · Frist: 6/10');
    expect(buildFeed(weeks(2), { ...prefs, deadlines: true }, null, now)).toHaveProperty('problem');
  });

  it('the hash ignores DTSTAMP, so an unchanged schedule is not uploaded again', () => {
    const read = weeks(2, (dates) => ({ lessons: [lesson('x', dates[0])] }));
    const a = buildFeed(read, prefs, null, now);
    const b = buildFeed(read, prefs, null, now + 60_000);
    expect('hash' in a && 'hash' in b && a.hash === b.hash).toBe(true);
    const c = buildFeed(weeks(2, (dates) => ({ lessons: [lesson('x', dates[0], 'cancelled')] })), prefs, null, now);
    expect('hash' in c && 'hash' in a && c.hash !== a.hash).toBe(true);
  });
});
