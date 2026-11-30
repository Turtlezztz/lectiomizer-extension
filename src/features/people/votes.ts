// The signed-in student's 👍/👎 on a teacher (src/lib/votes.ts). Only runs
// when teacher ratings are on (the default) and the browser has granted the
// host permission; network errors leave the buttons out.
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { teacherVotesOn, useSettings } from '@/lib/settings';
import { isExtension } from '@/lib/storage';
import { useAccount, useSchoolId } from '@/lib/lectio/query';
import { applyVote, castVote, fetchTallies, fetchTally, hasVotesPermissions, requestVotesPermissions, TALLIES_PER_CALL, validIds, type Tally, type VoteValue } from '@/lib/votes';

export const VOTES_PERMISSION_KEY = ['teacher-votes-permission'];

const tallyKey = (school: string, teacherId: string, studentId: string) => ['teacher-votes', school, teacherId, studentId];

/** Whether ratings can run: turned on, ids known and the browser's permission granted (or still to ask for). */
function useVotesAccess() {
  const { settings } = useSettings();
  const schoolId = useSchoolId();
  const account = useAccount();
  const studentId = account.data?.data.elevId ?? '';
  const on = isExtension && teacherVotesOn(settings) && validIds({ schoolId, teacherId: '1', studentId });
  const client = useQueryClient();
  const permission = useQuery({ queryKey: VOTES_PERMISSION_KEY, enabled: on, queryFn: hasVotesPermissions, staleTime: Infinity });
  const grant = async () => {
    const granted = await requestVotesPermissions();
    client.setQueryData(VOTES_PERMISSION_KEY, granted);
    return granted;
  };
  return {
    schoolId,
    studentId,
    enabled: on && permission.data === true,
    /** On, but the browser hasn't granted the permission yet: ask in a click. */
    needsPermission: on && permission.data === false,
    grant,
  };
}

/**
 * Every listed teacher's tally, fetched TALLIES_PER_CALL at a time, and put in
 * each teacher's own query so the rows (useTeacherVotes with fetch: false) show them.
 */
export function useTeacherTallies(teacherIds: string[]) {
  const access = useVotesAccess();
  const client = useQueryClient();
  const valid = teacherIds.filter((id) => /^\d{1,15}$/.test(id));
  const chunks: string[][] = [];
  for (let i = 0; i < valid.length; i += TALLIES_PER_CALL) chunks.push(valid.slice(i, i + TALLIES_PER_CALL));
  useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: ['teacher-votes-list', access.schoolId, access.studentId, chunk],
      enabled: access.enabled,
      queryFn: async () => {
        const tallies = await fetchTallies({ schoolId: access.schoolId, studentId: access.studentId }, chunk);
        for (const [id, tally] of Object.entries(tallies)) client.setQueryData(tallyKey(access.schoolId, id, access.studentId), tally);
        return tallies;
      },
      staleTime: 60_000,
      retry: false,
    })),
  });
  return { needsPermission: access.needsPermission, grant: access.grant };
}

/** One teacher's tally and vote. With fetch: false it only shows what useTeacherTallies has fetched. */
export function useTeacherVotes(teacherId: string, { fetch = true }: { fetch?: boolean } = {}) {
  const { schoolId: school, studentId, enabled: allowed, needsPermission, grant } = useVotesAccess();
  const ids = { schoolId: school, teacherId, studentId };
  const enabled = allowed && validIds(ids);
  const client = useQueryClient();
  const key = tallyKey(school, teacherId, studentId);

  const tally = useQuery<Tally>({
    queryKey: key,
    enabled: enabled && fetch,
    queryFn: () => fetchTally(ids),
    // Fresh counts every time the page or card is opened (the card and the page share this query).
    staleTime: 0,
    retry: false,
  });

  const vote = useMutation({
    mutationFn: (value: VoteValue) => castVote(ids, value),
    onMutate: async (value) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Tally>(key);
      if (before) client.setQueryData<Tally>(key, applyVote(before, value));
      return { before };
    },
    onError: (_error, _value, context) => {
      if (context?.before) client.setQueryData(key, context.before);
    },
    onSuccess: (next) => client.setQueryData(key, next),
  });

  return { enabled, needsPermission, grant, tally, vote };
}
