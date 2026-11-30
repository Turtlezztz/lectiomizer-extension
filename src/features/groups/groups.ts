// Grupper: every group at the school (clubs, committees, classes, years, teacher
// groups). Lectio lists them only in Avanceret skema's search data; see
// readers/groups.js. A group is a holdelement, so it shares the hold pages.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPage, getText } from '@/lib/lectio/client';
import { pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { readGroups, readGroupSourceUrl, readHolds } from '@/lib/lectio/readers/groups.js';
import { teamRoute } from '@/features/teams/teams';
import { compareText, fold } from '@/features/people/directory';

export type GroupKind = 'other' | 'class' | 'year' | 'teachers';

export interface Group {
  id: string;
  name: string;
  kind: GroupKind;
  /** Lowercased, accent-folded text to search in. */
  search: string;
}

export const GROUP_KINDS: Array<{ kind: GroupKind; label: string; description: string }> = [
  { kind: 'other', label: 'Klubber, udvalg og andre', description: 'Grupper oprettet på skolen' },
  { kind: 'class', label: 'Klasser', description: 'Alle elever eller lærere i en klasse' },
  { kind: 'year', label: 'Årgange', description: 'Alle elever på en årgang' },
  { kind: 'teachers', label: 'Lærergrupper', description: 'Lærere i en klasse eller et fag' },
];

/** Lectio's Avanceret skema, where the list comes from and the nearest page to show it. */
export const GROUPS_PATH = 'FindSkemaAdv.aspx';
export const groupRoute = (id: string) => `/groups/${encodeURIComponent(id)}`;
/** With reporttype=withpics: a group's default member view is a class photo without the table. */
export const groupMembersPath = (id: string) => `subnav/members.aspx?holdelementid=${encodeURIComponent(id)}&showteachers=1&showstudents=1&reporttype=withpics`;

async function loadSearchData(school: string): Promise<string> {
  const source = readGroupSourceUrl(await getPage(pageUrl(school, GROUPS_PATH)));
  if (!source) throw new Error('Lectio viste ikke listen over grupper.');
  return getText(source);
}

const toGroups = (json: string): Group[] =>
  (readGroups(json) as Array<Omit<Group, 'search'>>).map((g) => ({ ...g, search: fold(g.name) }));

export async function loadGroups(school: string): Promise<Group[]> {
  return toGroups(await loadSearchData(school));
}

export function useGroups() {
  const school = useSchoolId();
  return useQuery({
    queryKey: ['lectio-groups', school],
    queryFn: () => loadGroups(school),
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Every word must match. */
export function searchGroups(groups: Group[], query: string): Group[] {
  const words = fold(query).split(' ').filter(Boolean);
  return words.length ? groups.filter((g) => words.every((w) => g.search.includes(w))) : groups;
}

/** Groups by kind (in GROUP_KINDS order), names in natural order ("L1a2" before "L1a10"). */
export function groupGroups(groups: Group[]): Array<{ kind: GroupKind; label: string; description: string; groups: Group[] }> {
  return GROUP_KINDS.map((k) => ({
    ...k,
    groups: groups.filter((g) => g.kind === k.kind).sort((a, b) => compareText(a.name, b.name)),
  })).filter((k) => k.groups.length);
}

// ------------------------------------------------------------ by name

/** Groups and holds by folded name, to link names Lectio writes without an id (message recipients). */
export interface HoldIndex {
  groups: Map<string, string>;
  holds: Map<string, string>;
}

const nameKey = (name: string) => fold(name).replace(/\s+/g, ' ').trim();
const withoutParens = (name: string) => name.replace(/\s*\([^()]*\)\s*$/, '');

/** The app route for a group, hold or class Lectio names in text, e.g. a message's "Gruppen Alle 3. HTX-elever (Lyn)". */
export function holdRouteFor(index: HoldIndex, kind: string, name: string): string | null {
  const keys = [nameKey(name), nameKey(withoutParens(name))];
  const find = (map: Map<string, string>, extra: string[] = []) => {
    for (const key of [...keys, ...extra]) {
      const id = map.get(key);
      if (id) return id;
    }
    return null;
  };
  if (kind === 'Hold') {
    const id = find(index.holds);
    return id ? teamRoute(id) : null;
  }
  // A class's students are its builtin group "Alle <klasse>-elever".
  const group = find(index.groups, kind === 'Klasse' ? keys.map((k) => `alle ${k}-elever`) : []);
  if (group) return groupRoute(group);
  const hold = kind ? null : find(index.holds);
  return hold ? teamRoute(hold) : null;
}

/** Loads Avanceret skema's search data once and indexes its groups and holds; also fills the Grupper list's cache. */
export function useHoldIndex(enabled = true) {
  const school = useSchoolId();
  const client = useQueryClient();
  return useQuery({
    queryKey: ['lectio-hold-index', school],
    enabled,
    queryFn: async (): Promise<HoldIndex> => {
      const json = await loadSearchData(school);
      const groups = toGroups(json);
      if (!client.getQueryData(['lectio-groups', school])) client.setQueryData(['lectio-groups', school], groups);
      const index: HoldIndex = { groups: new Map(), holds: new Map() };
      for (const g of groups) if (!index.groups.has(nameKey(g.name))) index.groups.set(nameKey(g.name), g.id);
      for (const h of readHolds(json) as Array<{ id: string; name: string }>) if (!index.holds.has(nameKey(h.name))) index.holds.set(nameKey(h.name), h.id);
      return index;
    },
    staleTime: 6 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}
