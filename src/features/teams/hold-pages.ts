// The hold's other Lectio pages (Lectio's tabs on a hold): forløbsliste, materialer,
// modulregnskab, the hold's undervisningsbeskrivelse and its studieplan.
import { useLectioPage } from '@/lib/lectio/query';
import { readMaterials, readModuleAccount, readPhaseList } from '@/lib/lectio/readers/teams.js';

const q = (id: string) => encodeURIComponent(id);
export const memberSchedulePath = (id: string) => `SkemaNy.aspx?type=holdelement&holdelementid=${q(id)}&medlemmer=1`;
export const teamStudyPlanPath = (id: string) => `studieplan.aspx?displaytype=ugeteksttabel&holdelementid=${q(id)}`;
export const phaseListPath = (id: string) => `studieplan/forloebsliste.aspx?holdelementid=${q(id)}`;
export const teamDescriptionPath = (id: string) => `studieplan/hold_undervisningsbeskrivelse.aspx?holdelementid=${q(id)}`;
export const materialsPath = (id: string) => `MaterialOverview.aspx?holdelementid=${q(id)}`;
export const moduleAccountPath = (id: string) => `subnav/modulregnskab.aspx?holdelementid=${q(id)}`;
export const holdBooksPath = (holdId: string) => `BD/HoldReservations.aspx?HoldID=${q(holdId)}`;
/** In-app route for the hold's documents (addressed by the hold id). */
export const holdDocumentsRoute = (holdId: string) => `/documents?folder=${q(`H${holdId}__`)}`;
/** The hold's message folder: Lectio's own `mappeid` from its Beskeder tab. */
export const holdMessagesRoute = (folderId: string) => `/messages?mappe=${q(folderId)}`;

export interface Period {
  /** "YYYY-MM-DD" */
  start: string | null;
  end: string | null;
}

export interface PhaseListItem {
  id: string;
  title: string;
  href: string;
  periods: Period[];
  estimate: number | null;
  modules: number | null;
}

export interface Material {
  title: string;
  type: string;
  bookDepot: boolean;
  comment: string;
}

export interface ModuleRow {
  name: string;
  taught: { held: number | null; planned: number | null };
  other: { held: number | null; planned: number | null };
  total: number | null;
  norm: number | null;
  /** Percent, e.g. -38.1 */
  deviation: number | null;
}

export interface ModuleAccount {
  hold: ModuleRow | null;
  teachers: ModuleRow[];
  notes: string[];
}

export const usePhaseList = (id: string) => useLectioPage(phaseListPath(id), readPhaseList as (doc: Document) => PhaseListItem[], { staleTime: 10 * 60_000 });
export const useMaterials = (id: string) => useLectioPage(materialsPath(id), readMaterials as (doc: Document) => Material[], { staleTime: 30 * 60_000 });
export const useModuleAccount = (id: string) => useLectioPage(moduleAccountPath(id), readModuleAccount as (doc: Document) => ModuleAccount, { staleTime: 10 * 60_000 });

const day = (s: string | null) => (s ? new Date(`${s}T00:00`) : null);

type State = 'past' | 'now' | 'future';

/** Where a period is relative to today (its end day counts as running). */
function periodState(p: Period, now: Date): State {
  const start = day(p.start);
  const end = day(p.end);
  // The next local midnight, not +24 h: a day is 23 or 25 hours when the clocks change.
  if (end) end.setDate(end.getDate() + 1);
  if (end && now >= end) return 'past';
  if (start && now >= start) return 'now';
  return 'future';
}

/** A forløb runs while any of its periods does, and is over once they all are. */
export function phaseListState(p: PhaseListItem, now: Date): State {
  const states = p.periods.map((period) => periodState(period, now));
  if (states.includes('now')) return 'now';
  return states.length && states.every((s) => s === 'past') ? 'past' : 'future';
}
