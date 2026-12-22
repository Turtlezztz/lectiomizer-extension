// Content of the hold page's Studieplan, Materialer and Modulregnskab tabs.
import { Link } from 'react-router';
import { BookMarked, ClipboardList, FileText, Library, ListTree, PieChart } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useLectioPage } from '@/lib/lectio/query';
import { appRoute } from '@/lib/lectio/paths';
import { readStudyPlan } from '@/lib/lectio/readers/studyplan.js';
import { readDescriptions } from '@/lib/lectio/readers/descriptions.js';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { HoldPhases, NowCard, PlanSkeleton, YearTimeline } from '@/features/studyplan/StudyPlanPage';
import { currentPhases, type PlanExercise, type StudyPlanData } from '@/features/studyplan/model';
import { useNow } from '@/features/schedule/hooks';
import { Description, type DescriptionsData } from '@/features/descriptions/DescriptionsPage';
import { phaseListState, teamDescriptionPath, teamStudyPlanPath, useMaterials, useModuleAccount, usePhaseList, type ModuleRow, type PhaseListItem } from './hold-pages';

type Query = { isPending: boolean; error: unknown; refetch: () => unknown };

/** Loading, error and empty states shared by the tabs. */
function Guard({ query, href, skeleton, children }: { query: Query; href: string; skeleton?: React.ReactNode; children: () => React.ReactNode }) {
  if (query.isPending) return <>{skeleton ?? <ListSkeleton />}</>;
  if (query.error)
    return (
      <Card>
        <ErrorState error={query.error} onRetry={() => query.refetch()} href={href} />
      </Card>
    );
  return <>{children()}</>;
}

// ---------------------------------------------------------------- Studieplan → Kalender

const readPlan = readStudyPlan as (doc: Document) => StudyPlanData;

export function TeamStudyPlan({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const query = useLectioPage(teamStudyPlanPath(teamId), readPlan);
  const now = useNow(60_000);
  return (
    <Guard query={query} href={lectioHref} skeleton={<PlanSkeleton />}>
      {() => {
        // This hold's plan; another hold's is only used when Lectio returned a single, unnamed one.
        const raw = query.data?.data.holds ?? [];
        const own = raw.filter((h) => h.id === teamId);
        const holds = (own.length ? own : raw.length === 1 && !raw[0].id ? raw : []).filter((h) => h.phases.length || h.exercises.length);
        if (!holds.length)
          return (
            <Card>
              <EmptyState icon={<ListTree />} title="Ingen forløb" description="Holdet har ingen forløb i studieplanen." />
            </Card>
          );
        const current = currentPhases(holds, now);
        const planned = holds.filter((h) => h.phases.length);
        const exercises = holds.flatMap((h) => h.exercises);
        return (
          <div className="space-y-6">
            {current.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {current.map(({ hold, phase, next }) => (
                  <NowCard key={hold.id + phase.id} hold={hold} phase={phase} next={next} now={now} />
                ))}
              </div>
            )}
            {planned.length > 0 && <YearTimeline holds={planned} now={now} />}
            {exercises.length > 0 && <Exercises exercises={exercises} now={now} />}
            {planned.map((hold) => (
              <HoldPhases key={hold.id} hold={hold} now={now} />
            ))}
          </div>
        );
      }}
    </Guard>
  );
}

/** Skriftligt arbejde in the studieplan, by deadline; past deadlines muted. */
function Exercises({ exercises, now }: { exercises: PlanExercise[]; now: Date }) {
  const sorted = [...exercises].sort((a, b) => (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity));
  return (
    <section>
      <h3 className="mb-2 ml-0.5 flex items-baseline justify-between gap-3 text-[13.5px] font-semibold text-fg">
        <span className="flex items-center gap-1.5"><ClipboardList className="size-4 text-fg-subtle" /> Skriftligt arbejde</span>
        <span className="text-[12.5px] font-normal text-fg-subtle tabular-nums">{exercises.length} {exercises.length === 1 ? 'opgave' : 'opgaver'}</span>
      </h3>
      <Card className="overflow-hidden">
        {sorted.map((e, i) => {
          const past = !!e.deadline && e.deadline < now;
          const route = appRoute(e.href);
          const body = (
            <>
              <span className={cn('min-w-0 text-[13.5px] font-medium', past ? 'text-fg-muted' : 'text-fg')}>{e.title}</span>
              <span className="text-[12.5px] whitespace-nowrap text-fg-muted tabular-nums">
                {e.deadline ? fmtDate(e.deadline) + (e.deadline.getFullYear() !== now.getFullYear() ? ` ${e.deadline.getFullYear()}` : '') : ''}
                {e.studentHours != null && <span className="ml-2 text-fg-subtle">{e.studentHours.toLocaleString('da-DK')} t</span>}
              </span>
            </>
          );
          const cls = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 border-t border-border px-4 py-2.5 transition-colors first:border-t-0 hover:bg-surface-2/60';
          return route ? (
            <Link key={(e.href || '') + i} to={route} className={cls}>{body}</Link>
          ) : e.href ? (
            <a key={e.href + i} href={e.href} target="_blank" rel="noreferrer" className={cls}>{body}</a>
          ) : (
            <div key={i} className={cls}>{body}</div>
          );
        })}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------- Studieplan → Liste

const dayOf = (s: string | null) => (s ? new Date(`${s}T00:00`) : null);
function fmtDay(s: string | null, now: Date): string {
  const d = dayOf(s);
  if (!d) return '';
  return fmtDate(d) + (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '');
}

export function PhaseList({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const query = usePhaseList(teamId);
  const now = new Date();
  return (
    <Guard query={query} href={lectioHref}>
      {() => {
        const phases = query.data?.data ?? [];
        if (!phases.length)
          return (
            <Card>
              <EmptyState icon={<ListTree />} title="Ingen forløb" description="Holdet har ingen forløb i studieplanen." />
            </Card>
          );
        return (
          <section>
            <h3 className="mb-2 ml-0.5 flex items-baseline justify-between gap-3 text-[13.5px] font-semibold text-fg">
              Holdets forløb <span className="text-[12.5px] font-normal text-fg-subtle tabular-nums">{phases.length} forløb</span>
            </h3>
            <Card className="overflow-hidden">
              {phases.map((p) => (
                <PhaseListRow key={p.id || p.title} phase={p} now={now} />
              ))}
            </Card>
          </section>
        );
      }}
    </Guard>
  );
}

function PhaseListRow({ phase: p, now }: { phase: PhaseListItem; now: Date }) {
  const state = phaseListState(p, now);
  const route = appRoute(p.href);
  const body = (
    <>
      <div className="min-w-0">
        <div className={cn('text-[13.5px] font-medium', state === 'past' ? 'text-fg-muted' : 'text-fg')}>{p.title}</div>
        {p.periods.length > 0 && (
          <div className="text-[12.5px] text-fg-muted tabular-nums">
            {p.periods.map(({ start, end }) => `${fmtDay(start, now)} – ${fmtDay(end, now)}`).join(', ')}
          </div>
        )}
      </div>
      {p.modules != null && <span className="text-[12.5px] whitespace-nowrap text-fg-muted tabular-nums">{p.modules} {p.modules === 1 ? 'modul' : 'moduler'}</span>}
    </>
  );
  const cls = cn(
    'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 border-t border-border px-4 py-2.5 transition-colors first:border-t-0 hover:bg-surface-2/60',
    state === 'now' && 'shadow-[inset_3px_0_0_var(--color-accent)]',
  );
  return route ? (
    <Link to={route} className={cls}>
      {body}
    </Link>
  ) : (
    <a href={p.href} target="_blank" rel="noreferrer" className={cls}>
      {body}
    </a>
  );
}

// ---------------------------------------------------------------- Studieplan → Undervisningsbeskrivelse

const readUvb = readDescriptions as (doc: Document) => DescriptionsData;

export function TeamDescription({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const query = useLectioPage(teamDescriptionPath(teamId), readUvb);
  return (
    <Guard query={query} href={lectioHref}>
      {() => {
        const data = query.data?.data;
        if (!data?.descriptions.length)
          return (
            <Card>
              <EmptyState icon={<FileText />} title="Ingen undervisningsbeskrivelse" description={data?.empty || 'Holdet har ingen undervisningsbeskrivelse endnu.'} />
            </Card>
          );
        return (
          <div className="space-y-8">
            {data.descriptions.map((d, i) => (
              <Description key={d.hold + i} description={d} />
            ))}
          </div>
        );
      }}
    </Guard>
  );
}

// ---------------------------------------------------------------- Materialer

export function Materials({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const query = useMaterials(teamId);
  return (
    <Guard query={query} href={lectioHref}>
      {() => {
        const items = query.data?.data ?? [];
        if (!items.length)
          return (
            <Card>
              <EmptyState icon={<Library />} title="Ingen materialer" description="Læreren har ikke lagt materialer på holdet." />
            </Card>
          );
        return (
          <Card className="overflow-hidden">
            {items.map((m, i) => (
              <div key={i} className="flex items-start gap-3 border-t border-border px-4 py-3 first:border-t-0">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-muted [&_svg]:size-4">
                  <BookMarked />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-fg">{m.title}</div>
                  <div className="text-[12.5px] text-fg-muted">{[m.type, m.bookDepot ? 'Fra bogdepotet' : ''].filter(Boolean).join(' · ')}</div>
                  {m.comment && <p className="mt-1 text-[13px] text-fg-muted">{m.comment}</p>}
                </div>
              </div>
            ))}
          </Card>
        );
      }}
    </Guard>
  );
}

// ---------------------------------------------------------------- Modulregnskab

const n = (v: number | null) => (v == null ? '–' : v.toLocaleString('da-DK'));

export function ModuleAccountView({ teamId, lectioHref }: { teamId: string; lectioHref: string }) {
  const query = useModuleAccount(teamId);
  return (
    <Guard query={query} href={lectioHref}>
      {() => {
        const data = query.data?.data;
        const hold = data?.hold;
        if (!hold)
          return (
            <Card>
              <EmptyState icon={<PieChart />} title="Intet modulregnskab" description="Lectio viste intet modulregnskab for holdet." />
            </Card>
          );
        const held = (hold.taught.held ?? 0) + (hold.other.held ?? 0);
        const share = hold.norm ? Math.min(1, held / hold.norm) : null;
        return (
          <div className="space-y-5">
            <Card className="grid grid-cols-2 gap-px overflow-hidden bg-border sm:grid-cols-4">
              <Stat label="Afholdt" value={n(held)} hint={hold.other.held ? `heraf ${n(hold.other.held)} anden aktivitet` : undefined} />
              <Stat label="Planlagt" value={n((hold.taught.planned ?? 0) + (hold.other.planned ?? 0))} />
              <Stat label="Holdnorm" value={n(hold.norm)} hint={hold.total != null ? `${n(hold.total)} i alt` : undefined} />
              <Stat label="Afvigelse" value={hold.deviation == null ? '–' : `${hold.deviation > 0 ? '+' : ''}${n(hold.deviation)} %`} />
            </Card>
            {share != null && (
              <div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`${held} af ${hold.norm} moduler afholdt`}>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${share * 100}%` }} />
                </div>
                <p className="mt-1.5 text-[12.5px] text-fg-muted tabular-nums">
                  {n(held)} af {n(hold.norm)} moduler afholdt
                </p>
              </div>
            )}
            {data.teachers.length > 0 && (
              <Card className="overflow-x-auto">
                <table className="w-full text-[13px] tabular-nums">
                  <thead>
                    <tr className="text-left text-[12px] text-fg-subtle">
                      <th className="px-4 py-2 font-medium">Lærer</th>
                      <th className="px-3 py-2 text-right font-medium">Afholdt</th>
                      <th className="px-3 py-2 text-right font-medium">Planlagt</th>
                      <th className="px-4 py-2 text-right font-medium">I alt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.teachers.map((t) => (
                      <TeacherRow key={t.name} row={t} />
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
            {data.notes.length > 0 && (
              <ul className="space-y-1 px-1 text-[12.5px] text-fg-subtle">
                {data.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </Guard>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-surface px-4 py-3">
      <div className="text-[12px] text-fg-subtle">{label}</div>
      <div className="text-[20px] font-semibold tracking-[-0.02em] text-fg tabular-nums">{value}</div>
      {hint && <div className="text-[12px] text-fg-muted">{hint}</div>}
    </div>
  );
}

function TeacherRow({ row }: { row: ModuleRow }) {
  return (
    <tr className="border-t border-border">
      <td className="px-4 py-2 text-fg">{row.name}</td>
      <td className="px-3 py-2 text-right text-fg-muted">{n((row.taught.held ?? 0) + (row.other.held ?? 0))}</td>
      <td className="px-3 py-2 text-right text-fg-muted">{n((row.taught.planned ?? 0) + (row.other.planned ?? 0))}</td>
      <td className="px-4 py-2 text-right text-fg">{n(row.total)}</td>
    </tr>
  );
}

function ListSkeleton() {
  return (
    <Card className="divide-y divide-border" aria-busy="true" aria-label="Indlæser">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </Card>
  );
}
