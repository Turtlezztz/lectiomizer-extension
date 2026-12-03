import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { MIN_VOTES, type VoteKind, type VoteValue } from '@/lib/votes';
import { useVotes } from './votes';

/** "+3", "0", "−2" (a real minus sign). */
export const formatScore = (score: number) => (score > 0 ? `+${score}` : score < 0 ? `−${-score}` : '0');

/**
 * 👍 score 👎 on a teacher's or a room's page and in their card. The score is 👍 minus 👎
 * and can be negative; for a teacher it shows a dash until MIN_VOTES students have voted
 * (a room's score is shown at once).
 * The student's own vote is marked; pressing it again removes it. Until the browser has granted access to the server it shows a
 * button that asks for it. Renders nothing while turned off or when the server
 * can't be reached.
 *
 * compact is a row in the teacher or room list: smaller, it only shows what
 * useTallies fetched, and the list itself asks for the permission.
 */
export function TeacherVotes({ teacherId, ...rest }: { teacherId: string; className?: string; compact?: boolean }) {
  return <Votes kind="teacher" id={teacherId} {...rest} />;
}

export function RoomVotes({ roomId, ...rest }: { roomId: string; className?: string; compact?: boolean }) {
  return <Votes kind="room" id={roomId} {...rest} />;
}

function Votes({ kind, id, className, compact }: { kind: VoteKind; id: string; className?: string; compact?: boolean }) {
  const { enabled, needsPermission, grant, tally, vote } = useVotes(kind, id, { fetch: !compact });
  if (needsPermission && !compact)
    return (
      <button
        type="button"
        onClick={() => void grant()}
        title="Lectiomizer beder browseren om lov til at kontakte sin server"
        className={cn('inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-[12.5px] text-fg-muted transition-colors hover:border-border-strong hover:text-fg [&_svg]:size-3.5', className)}
      >
        <ThumbsUp /> Vis bedømmelser
      </button>
    );
  if (!enabled || !tally.data) return null;
  const data = tally.data;

  if ('optedOut' in data) return compact ? null : <p className={cn('text-[12.5px] text-fg-subtle', className)}>{kind === 'room' ? 'Lokalet kan ikke bedømmes' : 'Læreren har fravalgt bedømmelser'}</p>;

  const option = (value: 1 | -1) => {
    const chosen = data.myVote === value;
    const Icon = value === 1 ? ThumbsUp : ThumbsDown;
    const label = value === 1 ? 'Godt' : 'Ikke godt';
    return (
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={chosen ? `${label} (din stemme). Tryk for at fjerne den` : `Stem ${label.toLowerCase()}`}
        title={chosen ? 'Fjern din stemme' : `Stem ${label.toLowerCase()}`}
        disabled={vote.isPending}
        onClick={() => vote.mutate((chosen ? 0 : value) as VoteValue)}
        className={cn(
          'inline-flex items-center justify-center rounded-md border transition-colors disabled:opacity-60',
          compact ? 'size-6 [&_svg]:size-3' : 'size-7 [&_svg]:size-3.5',
          chosen
            ? value === 1
              ? 'border-success/40 bg-success-soft text-success'
              : 'border-danger/40 bg-danger-soft text-danger'
            : 'border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg',
        )}
      >
        <Icon className={cn(chosen && 'fill-current')} />
      </button>
    );
  };

  return (
    <div className={cn('flex items-center', compact ? 'gap-1' : 'gap-1.5', className)} role="group" aria-label={kind === 'room' ? 'Bedømmelse af lokalet' : 'Bedømmelse af læreren'}>
      {option(1)}
      {data.score === null ? (
        <span
          className={cn('text-center tabular-nums text-fg-subtle', compact ? 'min-w-6 text-[12.5px]' : 'min-w-8 text-[13.5px]')}
          title={`Tallet vises, når mindst ${MIN_VOTES} har stemt`}
          aria-live="polite"
        >
          <span className="sr-only">Tallet vises, når mindst {MIN_VOTES} har stemt</span>
          <span aria-hidden>–</span>
        </span>
      ) : (
        <span
          className={cn('text-center font-semibold tabular-nums', compact ? 'min-w-6 text-[12.5px]' : 'min-w-8 text-[13.5px]', data.score > 0 ? 'text-success' : data.score < 0 ? 'text-danger' : 'text-fg-muted')}
          title="👍 minus 👎"
          aria-live="polite"
        >
          <span className="sr-only">Samlet: </span>
          {formatScore(data.score)}
        </span>
      )}
      {option(-1)}
    </div>
  );
}
