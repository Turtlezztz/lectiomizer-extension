import { Link } from 'react-router';
import { BookOpen, CalendarDays, FileText, Loader2, MapPin } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { appRoute } from '@/lib/lectio/paths';
import { cn } from '@/lib/cn';
import { useNow } from '@/features/schedule/hooks';
import { groupByWeek, hasContent, timeState, useTeamActivities, weekSpan, type ActivityItem, type TeamActivity } from './activities';

/** Holdets aktiviteter, week by week. Modules with a title or homework get room; empty ones take one line. */
export function ActivitiesView({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const { query, setMode, switching, switchError } = useTeamActivities(teamId);
  const data = query.data?.data;
  const now = useNow();

  if (query.isPending) return <ActivitiesSkeleton />;
  // A failed reload keeps the list on screen (see the message below); only a first load has nothing to show.
  if (!data)
    return (
      <Card>
        <ErrorState error={query.error} onRetry={() => query.refetch()} href={lectioHref} />
      </Card>
    );

  const weeks = groupByWeek(data.rows);
  return (
    <div className="space-y-5">
      {data.modes.length > 1 && (
        <div className="flex items-center justify-end gap-2">
          {switching && <Loader2 className="size-4 animate-spin text-fg-subtle" aria-label="Henter" />}
          <Select value={data.mode} onChange={(e) => setMode(e.target.value)} disabled={switching || !!query.data?.offline} aria-label="Vis aktiviteter" className="w-52">
            {data.modes.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
      )}
      {switchError && <p className="text-right text-[13px] text-danger">{switchError.message}</p>}
      {query.error && (
        <p role="alert" className="text-right text-[13px] text-danger">
          Listen kunne ikke opdateres: {query.error.message}{' '}
          <button type="button" onClick={() => query.refetch()} disabled={query.isFetching} className="font-medium underline disabled:opacity-60">
            Prøv igen
          </button>
        </p>
      )}

      {!weeks.length ? (
        <Card>
          <EmptyState icon={<CalendarDays />} title="Ingen aktiviteter" description="Lectio viste ingen moduler for holdet med det valgte filter." />
        </Card>
      ) : (
        weeks.map((w) => (
          <section key={w.key || 'uden-uge'} aria-label={w.week ? `Uge ${w.week.week}` : 'Uden uge'}>
            <h3 className="mb-2 ml-0.5 flex items-baseline gap-2.5">
              <span className="text-[13.5px] font-semibold text-fg">{w.week ? `Uge ${w.week.week}` : 'Uden uge'}</span>
              {w.week && <span className="text-[12.5px] text-fg-subtle">{weekSpan(w.week, now.getFullYear())}</span>}
            </h3>
            <Card className="overflow-hidden">
              {w.rows.map((row, i) => (
                <ActivityRow key={row.absid || i} row={row} state={timeState(row, now)} />
              ))}
            </Card>
          </section>
        ))
      )}
    </div>
  );
}

function ActivityRow({ row, state }: { row: TeamActivity; state: 'past' | 'now' | 'future' }) {
  const full = hasContent(row);
  const lessonTo = row.absid ? `/lesson/${encodeURIComponent(row.absid)}` : null;
  const cancelled = row.status === 'cancelled';
  return (
    <div
      className={cn(
        'grid grid-cols-[88px_minmax(0,1fr)_auto] items-start gap-x-3.5 border-t border-border px-4 transition-colors first:border-t-0 hover:bg-surface-2/60 max-sm:grid-cols-[72px_minmax(0,1fr)_auto] max-sm:gap-x-2.5',
        full ? 'py-3' : 'py-2',
        state === 'now' && 'shadow-[inset_3px_0_0_var(--color-accent)]',
      )}
    >
      <div className="min-w-0">
        <MaybeLink to={lessonTo} className={cn('block text-[13.5px] font-semibold tabular-nums hover:text-accent', state === 'past' ? 'text-fg-muted' : 'text-fg', cancelled && 'line-through decoration-danger/60')}>
          {row.date || row.module}
        </MaybeLink>
        {full && row.date && <div className="text-[12.5px] text-fg-muted">{row.module}</div>}
      </div>

      <div className={cn('min-w-0 [overflow-wrap:anywhere]', full ? 'grid gap-1.5 max-sm:col-span-2' : '')}>
        {!full && <span className="text-[13px] text-fg-subtle">{row.date ? row.module : ''}</span>}
        {row.title && (
          <MaybeLink to={lessonTo} className={cn('block text-[14px] font-semibold tracking-[-0.005em] hover:text-accent', state === 'past' ? 'text-fg-muted' : 'text-fg')}>
            {row.title}
          </MaybeLink>
        )}
        {row.note && <p className="text-[13.5px] whitespace-pre-line text-fg-muted">{row.note}</p>}
        {row.items.map((item, i) => (
          <Item key={i} item={item} lessonTo={lessonTo} />
        ))}
      </div>

      <div className={cn('flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-fg-muted', full && 'max-sm:col-start-2 max-sm:row-start-2 max-sm:mt-1.5')}>
        {cancelled ? <span className="font-semibold text-danger">Aflyst</span> : row.status === 'changed' ? <span className="font-semibold text-warning-soft-fg">Ændret</span> : null}
        {state === 'now' && !cancelled && <span className="font-semibold text-accent">Nu</span>}
        {row.room && (
          <>
            <MapPin className="size-3.5" aria-label="Lokale" />
            {row.room}
          </>
        )}
      </div>
    </div>
  );
}

function Item({ item, lessonTo }: { item: ActivityItem; lessonTo: string | null }) {
  // Homework links go to the module's page (it shows the homework); files and other links open as they are.
  const inApp = /aktivitetforside/i.test(item.href) ? lessonTo : appRoute(item.href);
  const icon = (
    <span className={cn('mt-px flex size-[22px] shrink-0 items-center justify-center rounded-md [&_svg]:size-3.5', item.homework ? 'bg-accent-soft text-accent-soft-fg' : 'bg-surface-3 text-fg-muted')} title={item.homework ? 'Lektie' : 'Øvrigt indhold'}>
      {item.homework ? <BookOpen /> : <FileText />}
    </span>
  );
  const cls = 'flex items-start gap-2 text-[13.5px] text-fg hover:text-accent';
  return inApp ? (
    <Link to={inApp} className={cls}>
      {icon}
      <span className="min-w-0 whitespace-pre-line">{item.label}</span>
    </Link>
  ) : (
    <a href={item.href} target="_blank" rel="noreferrer" className={cls}>
      {icon}
      <span className="min-w-0 break-words whitespace-pre-line">{item.label}</span>
    </a>
  );
}

function MaybeLink({ to, className, children }: { to: string | null; className?: string; children: React.ReactNode }) {
  return to ? (
    <Link to={to} className={className}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  );
}

function ActivitiesSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Indlæser aktiviteter">
      {[3, 4].map((n, w) => (
        <div key={w}>
          <Skeleton className="mb-2 h-4 w-40" />
          <Card className="divide-y divide-border">
            {Array.from({ length: n }, (_, i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-3">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-4 w-10" />
              </div>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
