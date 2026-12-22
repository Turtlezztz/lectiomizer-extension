// Holdets aktiviteter: every module of a hold with its title and homework
// (aktivitet/AktivitetListe2.aspx), grouped by week for the team page.
import { useLectioAction, useLectioPage } from '@/lib/lectio/query';
import { readTeamActivities } from '@/lib/lectio/readers/teams.js';
import { addDays, mondayOf, type WeekRef } from '@/features/schedule/week';
import type { LessonStatus } from '@/features/schedule/lessons';

export interface ActivityItem {
  label: string;
  href: string;
  /** Lectio marks it as homework (else "øvrigt indhold", e.g. a file). */
  homework: boolean;
}

export interface TeamActivity {
  week: WeekRef | null;
  phase: { label: string; href: string } | null;
  absid: string;
  href: string | null;
  /** "ti 15/12" */
  date: string;
  /** "5. modul" */
  module: string;
  room: string;
  teachers: string[];
  status: LessonStatus;
  /** Local "YYYY-MM-DDTHH:mm" from the tooltip, when Lectio gave one. */
  start: string | null;
  end: string | null;
  title: string;
  note: string;
  items: ActivityItem[];
}

export interface TeamActivities {
  mode: string;
  modes: Array<{ value: string; label: string }>;
  modeField: string;
  rows: TeamActivity[];
}

export const teamActivitiesPath = (id: string) => `aktivitet/AktivitetListe2.aspx?holdelementid=${encodeURIComponent(id)}`;

const read = readTeamActivities as (doc: Document) => TeamActivities;

export function useTeamActivities(id: string) {
  const query = useLectioPage(teamActivitiesPath(id), read, { staleTime: 5 * 60_000 });
  const action = useLectioAction(query.data, read);
  const setMode = (mode: string) => {
    const field = query.data?.data.modeField;
    if (field) action.mutate({ target: field, argument: '', fields: { [field]: mode } });
  };
  return { query, setMode, switching: action.isPending, switchError: action.error };
}

export interface ActivityWeek {
  key: string;
  week: WeekRef | null;
  rows: TeamActivity[];
}

/** Consecutive rows of the same week, in Lectio's order. */
export function groupByWeek(rows: TeamActivity[]): ActivityWeek[] {
  const out: ActivityWeek[] = [];
  for (const row of rows) {
    const key = row.week ? `${row.week.year}-${row.week.week}` : '';
    const last = out[out.length - 1];
    if (last && last.key === key) last.rows.push(row);
    else out.push({ key, week: row.week, rows: [row] });
  }
  return out;
}

const day = (d: Date) => d.getDate();
const month = (d: Date) => d.toLocaleDateString('da-DK', { month: 'long' });

/**
 * Monday–Friday of a week: "14.–18. december", across months "28. december – 1. januar".
 * The year is added when the week's Friday is in another year than `thisYear` ("4.–8. januar 2027").
 */
export function weekSpan(week: WeekRef, thisYear?: number): string {
  const from = mondayOf(week);
  const to = addDays(from, 4);
  const year = thisYear !== undefined && to.getFullYear() !== thisYear ? ` ${to.getFullYear()}` : '';
  return (from.getMonth() === to.getMonth() ? `${day(from)}.–${day(to)}. ${month(to)}` : `${day(from)}. ${month(from)} – ${day(to)}. ${month(to)}`) + year;
}

const parseStamp = (s: string | null) => (s ? new Date(s) : null);

/** Where the module is relative to `now`. */
export function timeState(row: TeamActivity, now: Date): 'past' | 'now' | 'future' {
  const start = parseStamp(row.start);
  const end = parseStamp(row.end);
  if (!start || !end) return 'future';
  if (end <= now) return 'past';
  if (start <= now) return 'now';
  return 'future';
}

/** The module has something to show besides its date. */
export const hasContent = (row: TeamActivity) => !!(row.title || row.note || row.items.length);
