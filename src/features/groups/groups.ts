// Grupper: every group at the school (clubs, committees, classes, years, teacher
// groups). Lectio lists them only in Avanceret skema's search data; see
// readers/groups.js. A group is a holdelement, so it shares the hold pages.
import { useQuery } from '@tanstack/react-query';
import { getPage, getText } from '@/lib/lectio/client';
import { pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { readGroups, readGroupSourceUrl } from '@/lib/lectio/readers/groups.js';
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

export async function loadGroups(school: string): Promise<Group[]> {
  const source = readGroupSourceUrl(await getPage(pageUrl(school, GROUPS_PATH)));
  if (!source) throw new Error('Lectio viste ikke listen over grupper.');
  const groups = readGroups(await getText(source)) as Array<Omit<Group, 'search'>>;
  return groups.map((g) => ({ ...g, search: fold(g.name) }));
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
