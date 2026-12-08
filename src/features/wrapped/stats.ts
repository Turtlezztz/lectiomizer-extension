// "Lectio Wrapped": pure counting over data the readers already give us
// (schedule weeks, the assignment list and the absence totals). Nothing here
// guesses – a stat is null when the data doesn't support it.
import { isoWeek } from '@/lib/lectio/readers/schedule.js';
import { splitPerson, subjectName, type LessonStatus, type RawLesson } from '@/features/schedule/lessons';
import type { AssignmentItem } from '@/features/assignments/model';
import { parsePercent, type AbsenceData } from '@/features/absence/absence-utils';
import { addDays, mondayOf, weekOf, type WeekRef } from '@/features/schedule/week';

/** What we keep of a lesson (small enough to store a whole year locally). */
export interface SlimLesson {
  id: string;
  start: string;
  end: string;
  status: LessonStatus;
  title: string;
  holds: string[];
  teachers: string[];
  rooms: string[];
}

export const slim = (l: RawLesson): SlimLesson => ({
  id: l.id,
  start: l.start,
  end: l.end,
  status: l.status,
  title: l.title,
  holds: l.holds || [],
  teachers: l.teachers || [],
  rooms: l.rooms || [],
});

/** Lessons that really fall in the given week (Lectio answers weeks outside the school year with another week). */
export function inWeek(lessons: RawLesson[], ref: WeekRef): RawLesson[] {
  const from = mondayOf(ref).getTime();
  const to = addDays(mondayOf(ref), 7).getTime();
  return lessons.filter((l) => {
    const t = new Date(l.start).getTime();
    return t >= from && t < to;
  });
}

/** ISO weeks of a school year (August–July) up to and including `now`'s week. */
export function schoolYearWeeks(year: number, now = new Date()): WeekRef[] {
  const first = mondayOf(weekOf(new Date(year, 7, 1)));
  const end = Math.min(new Date(year + 1, 6, 31).getTime(), now.getTime());
  const out: WeekRef[] = [];
  for (let d = first; d.getTime() <= end; d = addDays(d, 7)) out.push(weekOf(d));
  return out;
}

/** A week is finished (its lessons won't change any more) when it ended before `now`. */
export const weekFinished = (ref: WeekRef, now = new Date()) => addDays(mondayOf(ref), 7).getTime() <= now.getTime();

function top(counts: Map<string, number>): { key: string; count: number } | null {
  let best: { key: string; count: number } | null = null;
  for (const [key, count] of counts) if (!best || count > best.count || (count === best.count && key.localeCompare(best.key, 'da') < 0)) best = { key, count };
  return best;
}

const bump = (m: Map<string, number>, key: string, by = 1) => m.set(key, (m.get(key) || 0) + by);

export interface LessonStats {
  /** Lessons held so far (not cancelled, already over). */
  held: number;
  /** Hours spent in those lessons. */
  hours: number;
  cancelled: number;
  mostCancelled: { subject: string; count: number } | null;
  busiestWeek: { week: number; year: number; count: number } | null;
  topSubject: { subject: string; count: number; hours: number } | null;
  topRoom: { room: string; count: number } | null;
  topTeacher: { name: string; count: number } | null;
  /** Held lessons Lectio marked as changed. */
  changed: number;
  /** Hours that were cancelled. */
  cancelledHours: number;
  /** Up to five subjects with the most hours. */
  topSubjects: { subject: string; count: number; hours: number }[];
  /** Up to three teachers seen most often. */
  topTeachers: { name: string; count: number }[];
  subjectCount: number;
  teacherCount: number;
  roomCount: number;
  /** Held lessons that started before 9:00. */
  early: number;
  /** Days with at least one held lesson. */
  days: number;
  /** The day with the most held lessons. */
  longestDay: { date: string; count: number; from: string; to: string } | null;
  /** Hours per weekday, Monday first (Saturday/Sunday left out). */
  weekdays: number[];
  /** Hours per calendar month, in order. */
  months: { year: number; month: number; hours: number }[];
}

export function lessonStats(lessons: SlimLesson[], now = new Date()): LessonStats {
  const seen = new Set<string>();
  let held = 0;
  let minutes = 0;
  let cancelled = 0;
  const cancelledBy = new Map<string, number>();
  const perWeek = new Map<string, number>();
  const subjects = new Map<string, number>();
  const subjectMinutes = new Map<string, number>();
  const rooms = new Map<string, number>();
  const teachers = new Map<string, number>();
  let changed = 0;
  let cancelledMinutes = 0;
  let early = 0;
  const perDay = new Map<string, { count: number; from: number; to: number }>();
  const weekdayMinutes = [0, 0, 0, 0, 0];
  const monthMinutes = new Map<string, number>();
  for (const l of lessons) {
    const key = l.id || `${l.start}|${l.holds.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Only teaching: modules with a team (events like "Studietur" have none).
    if (!l.holds.length) continue;
    const start = new Date(l.start);
    const end = new Date(l.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end.getTime() > now.getTime()) continue;
    const subject = subjectName(l.holds[0]);
    if (l.status === 'cancelled') {
      cancelled++;
      bump(cancelledBy, subject);
      cancelledMinutes += Math.max(0, (end.getTime() - start.getTime()) / 60_000);
      continue;
    }
    held++;
    if (l.status === 'changed') changed++;
    const length = Math.max(0, (end.getTime() - start.getTime()) / 60_000);
    minutes += length;
    if (start.getHours() < 9) early++;
    const day = dayKey(start);
    const d = perDay.get(day);
    if (d) {
      d.count++;
      d.from = Math.min(d.from, start.getTime());
      d.to = Math.max(d.to, end.getTime());
    } else perDay.set(day, { count: 1, from: start.getTime(), to: end.getTime() });
    const weekday = (start.getDay() + 6) % 7;
    if (weekday < 5) weekdayMinutes[weekday] += length;
    bump(monthMinutes, `${start.getFullYear()}-${String(start.getMonth()).padStart(2, '0')}`, length);
    const { week, year } = isoWeek(start);
    bump(perWeek, `${year}-${String(week).padStart(2, '0')}`);
    bump(subjects, subject);
    bump(subjectMinutes, subject, length);
    if (l.rooms[0]) bump(rooms, l.rooms[0]);
    for (const t of l.teachers) bump(teachers, t);
  }
  const week = top(perWeek);
  const subject = top(subjects);
  const cancelledTop = top(cancelledBy);
  const room = top(rooms);
  const teacher = top(teachers);
  let longest: [string, { count: number; from: number; to: number }] | null = null;
  for (const entry of perDay) {
    const [key, d] = entry;
    if (!longest || d.count > longest[1].count || (d.count === longest[1].count && (d.to - d.from > longest[1].to - longest[1].from || (d.to - d.from === longest[1].to - longest[1].from && key < longest[0]))))
      longest = entry;
  }
  return {
    held,
    hours: Math.round(minutes / 60),
    cancelled,
    mostCancelled: cancelledTop ? { subject: cancelledTop.key, count: cancelledTop.count } : null,
    busiestWeek: week ? { year: +week.key.slice(0, 4), week: +week.key.slice(5), count: week.count } : null,
    topSubject: subject ? { subject: subject.key, count: subject.count, hours: Math.round((subjectMinutes.get(subject.key) || 0) / 60) } : null,
    topRoom: room ? { room: room.key, count: room.count } : null,
    topTeacher: teacher ? { name: splitPerson(teacher.key).name, count: teacher.count } : null,
    changed,
    cancelledHours: Math.round(cancelledMinutes / 60),
    topSubjects: ranked(subjectMinutes)
      .slice(0, 5)
      .map(({ key, count }) => ({ subject: key, count: subjects.get(key) || 0, hours: Math.round(count / 60) })),
    topTeachers: ranked(teachers)
      .slice(0, 3)
      .map(({ key, count }) => ({ name: splitPerson(key).name, count })),
    subjectCount: subjects.size,
    teacherCount: teachers.size,
    roomCount: rooms.size,
    early,
    days: perDay.size,
    longestDay: longest ? { date: longest[0], count: longest[1].count, from: hhmm(new Date(longest[1].from)), to: hhmm(new Date(longest[1].to)) } : null,
    weekdays: weekdayMinutes.map((m) => Math.round(m / 60)),
    months: [...monthMinutes]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, m]) => ({ year: +key.slice(0, 4), month: +key.slice(5), hours: Math.round(m / 60) })),
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const hhmm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** Highest count first, ties alphabetically. */
function ranked(counts: Map<string, number>): { key: string; count: number }[] {
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'da'));
}

export interface Persona {
  id: 'loyal' | 'early' | 'specialist' | 'explorer' | 'unlucky' | 'marathon' | 'allround';
  title: string;
  text: string;
}

/** A playful "Lectio type" from the numbers – the first rule that fits wins. */
export function persona(s: LessonStats, absencePercent: number | null): Persona {
  const scheduled = s.held + s.cancelled;
  const topShare = s.topSubject && s.held ? s.topSubject.count / s.held : 0;
  if (absencePercent !== null && absencePercent < 3 && s.held >= 50)
    return { id: 'loyal', title: 'Den trofaste', text: 'Du var der næsten hver gang. Lærerne kan regne med dig.' };
  if (s.held >= 50 && s.early / s.held >= 0.5)
    return { id: 'early', title: 'Morgenfuglen', text: 'Over halvdelen af dine moduler startede før kl. 9. Kaffen har arbejdet hårdt.' };
  if (topShare >= 0.25 && s.topSubject)
    return { id: 'specialist', title: 'Specialisten', text: `${s.topSubject.subject} fyldte mere end en fjerdedel af dit skema.` };
  if (s.roomCount >= 20)
    return { id: 'explorer', title: 'Opdagelsesrejsende', text: `Du har været i ${s.roomCount} forskellige lokaler. Du kender skolen ud og ind.` };
  if (scheduled >= 50 && s.cancelled / scheduled >= 0.07)
    return { id: 'unlucky', title: 'Aflysningsmagneten', text: 'Mere end hvert 15. modul blev aflyst. Held eller uheld?' };
  if (s.longestDay && s.longestDay.count >= 6)
    return { id: 'marathon', title: 'Maratonløberen', text: `${s.longestDay.count} moduler på én dag – du kan klare hvad som helst.` };
  return { id: 'allround', title: 'Allrounderen', text: `${s.subjectCount} fag, ${s.teacherCount} lærere – du har prøvet lidt af det hele.` };
}

/** Lectio Wrapped is offered on the front page in May, when the school year is almost over. */
export const isWrappedSeason = (now = new Date()) => now.getMonth() === 4;

/** "4,00" → 4, "1,5 timer" → 1.5, "" → 0 */
export function parseHours(value: string | null | undefined): number {
  const m = String(value || '').match(/(\d+(?:[.,]\d+)?)/);
  const n = m ? Number(m[1].replace(',', '.')) : 0;
  return Number.isFinite(n) ? n : 0;
}

export interface AssignmentStats {
  delivered: number;
  total: number;
  /** Elevtimer of the handed-in assignments. */
  hours: number;
}

/** Assignments of the school year (by deadline; ones without a deadline count as this year). */
export function assignmentStats(items: Pick<AssignmentItem, 'statusKind' | 'deadline' | 'studentTime'>[], year: number): AssignmentStats {
  const inYear = items.filter((a) => {
    if (!a.deadline) return true;
    const d = a.deadline;
    return (d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1) === year;
  });
  const delivered = inYear.filter((a) => a.statusKind === 'delivered');
  const hours = delivered.reduce((sum, a) => sum + parseHours(a.studentTime), 0);
  return { delivered: delivered.length, total: inYear.length, hours: Math.round(hours * 10) / 10 };
}

/** Lectio's first absence total that is a percentage ("Fravær for moduler"). */
export function absenceStat(data: Pick<AbsenceData, 'totals'> | undefined): { label: string; value: string; percent: number } | null {
  for (const t of data?.totals || []) {
    const percent = parsePercent(t.value);
    if (percent !== null) return { label: t.label, value: t.value, percent };
  }
  return null;
}

/** Danish number: 1234.5 → "1.234,5". */
export const fmtNumber = (n: number) => n.toLocaleString('da-DK', { maximumFractionDigits: 1 });
