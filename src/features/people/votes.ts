// The signed-in student's 👍/👎 on a teacher (src/lib/votes.ts). Only runs
// when teacher ratings are turned on; network errors leave the buttons out.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSettings } from '@/lib/settings';
import { isExtension } from '@/lib/storage';
import { useAccount, useSchoolId } from '@/lib/lectio/query';
import { applyVote, castVote, fetchTally, validIds, type Tally, type VoteValue } from '@/lib/votes';

export function useTeacherVotes(teacherId: string) {
  const { settings } = useSettings();
  const school = useSchoolId();
  const account = useAccount();
  const ids = { schoolId: school, teacherId, studentId: account.data?.data.elevId ?? '' };
  const enabled = isExtension && !!settings.teacherVotes && validIds(ids);
  const key = ['teacher-votes', school, teacherId, ids.studentId];
  const client = useQueryClient();

  const tally = useQuery<Tally>({
    queryKey: key,
    enabled,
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

  return { enabled, tally, vote };
}
