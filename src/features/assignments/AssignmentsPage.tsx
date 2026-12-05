import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Eye, EyeOff, ExternalLink, Hourglass, List, LoaderCircle, MessageSquareText, PartyPopper, Search, SearchX, X } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useLectioAction, useLectioPage, useSchoolId, type Loaded } from '@/lib/lectio/query';
import { PATHS, appRoute, pageUrl } from '@/lib/lectio/paths';
import { readAssignments } from '@/lib/lectio/readers/assignments.js';
import { fmtDate, fmtTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { LIST_GROUPS, checkboxTarget, deadlineHint, exerciseId, groupAssignments, groupOf, holdsOf, hoursLabel, matches, recentAnswers, splitHiddenAssignments, type AssignmentItem, type AssignmentsData, type ListGroup } from './model';
import { getTerm, isPastTerm, termLabel } from '@/lib/lectio/term';
import { markCurrentFilterOff } from '@/lib/lectio/assignment-filter';
import { useTerm } from '@/lib/lectio/useTerm';
import { InlineError, StatusBadge, SubjectDot, UrgencyBadge } from './parts';
import { MonthCalendar } from './MonthCalendar';
import { useStudentStore } from '@/features/messages/store';
import { useNotices } from '@/lib/sync/hooks';

type View = 'all' | 'hidden' | ListGroup;
type Layout = 'list' | 'calendar';

/** Liste or Kalender: remembered on wider screens; phones always start with the list. */
function useLayout() {
  const stored = useStudentStore<Layout>('assignments-layout', 'list');
  const [narrow] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 639px)').matches);
  const [chosen, setChosen] = useState<Layout | null>(null);
  const layout = chosen ?? (narrow ? 'list' : stored.value);
  const set = (next: Layout) => {
    setChosen(next);
    if (!narrow) stored.update(() => next);
  };
  return [layout, set] as const;
}

const read = readAssignments as (doc: Document) => AssignmentsData;

/** Assignments the student hid (exerciseids), e.g. another year's on a team they are still on. */
function useHiddenAssignments() {
  const store = useStudentStore<string[]>('hidden-assignments', []);
  const toggle = (id: string) => store.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  return { ids: store.value, toggle };
}

export default function AssignmentsPage() {
  const school = useSchoolId();
  const { data: loaded, isPending, error, refetch } = useLectioPage(PATHS.assignments, read);
  const lectioUrl = pageUrl(school, PATHS.assignments);
  const hidden = useHiddenAssignments();

  return (
    <Page>
      <PageHeader
        title="Opgaver"
        description={loaded ? <Summary items={splitHiddenAssignments(loaded.data.assignments, hidden.ids).shown} /> : 'Dine afleveringer fra Lectio'}
        actions={
          loaded && (
            <Button variant="ghost" size="sm" asChild>
              <a href={lectioUrl} target="_blank" rel="noreferrer">
                <ExternalLink /> Åbn i Lectio
              </a>
            </Button>
          )
        }
      />
      {isPending ? (
        <ListSkeleton />
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={lectioUrl} />
        </Card>
      ) : (
        <AssignmentList loaded={loaded!} hidden={hidden} />
      )}
    </Page>
  );
}

function Summary({ items }: { items: AssignmentItem[] }) {
  const now = new Date();
  const upcoming = items.filter((a) => groupOf(a, now) === 'upcoming').length;
  const missing = items.filter((a) => groupOf(a, now) === 'missing').length;
  if (!items.length) return <>Dine afleveringer fra Lectio</>;
  return (
    <>
      {upcoming} kommende
      {missing > 0 && (
        <>
          {' · '}
          <span className="font-medium text-danger-soft-fg">{missing} mangler</span>
        </>
      )}
    </>
  );
}

function AssignmentList({ loaded, hidden }: { loaded: Loaded<AssignmentsData>; hidden: ReturnType<typeof useHiddenAssignments> }) {
  const data = loaded.data;
  const [view, setView] = useState<View>('all');
  const [search, setSearch] = useState('');
  const [hold, setHold] = useState('');
  const now = useMemo(() => new Date(), [data]);
  const { notices } = useNotices();
  const answered = useMemo(() => recentAnswers(notices, now), [notices, now]);
  const holds = useMemo(() => holdsOf(data.assignments), [data.assignments]);
  const split = useMemo(() => splitHiddenAssignments(data.assignments.filter((a) => matches(a, search, hold)), hidden.ids), [data.assignments, search, hold, hidden.ids]);
  const visible = view === 'hidden' ? split.hidden : split.shown;
  const grouped = useMemo(() => groupAssignments(split.shown, now, answered), [split.shown, now, answered]);
  const filtered = search.trim() !== '' || hold !== '';
  const [layout, setLayout] = useLayout();
  const filters = useFilterToggle(loaded);
  const term = useTerm();
  const past = isPastTerm(term);
  // "Vis kun aktuelle" (…CurrentExerciseFilterCB): in an earlier school year nothing is current.
  const onlyCurrent = data.filters.find((f) => /CurrentExercise/i.test(f.source.id) || /aktuelle/i.test(f.label));

  // Kommende, Mangler and Afleveret always; the others only when they have something (or are open).
  const always: View[] = ['missing', 'upcoming', 'delivered'];
  const options = [
    { value: 'all' as View, label: 'Alle', count: split.shown.length },
    ...LIST_GROUPS.filter((g) => always.includes(g.id) || grouped[g.id].length > 0 || view === g.id).map((g) => ({ value: g.id as View, label: g.title, count: grouped[g.id].length })),
    ...(split.hidden.length || view === 'hidden' ? [{ value: 'hidden' as View, label: 'Skjulte', count: split.hidden.length }] : []),
  ];
  // Mangler first: it is what needs doing now.
  const shown = view === 'hidden' ? [] : LIST_GROUPS.map((g) => g.id).filter((g) => grouped[g].length > 0 && (view === 'all' || view === g));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Segmented value={view} onChange={setView} options={options} className="self-start overflow-x-auto max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2" />
        <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-end">
          <label className="relative min-w-0 flex-1 basis-56 lg:max-w-72">
            <span className="sr-only">Søg i opgaver</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Søg i opgaver…" className="pl-9" />
          </label>
          {holds.length > 1 && (
            <label className="relative">
              <span className="sr-only">Vis hold</span>
              <select
                value={hold}
                onChange={(e) => setHold(e.target.value)}
                className={cn(
                  'h-9 appearance-none rounded-lg border border-border bg-surface pr-8 pl-3 text-sm text-fg outline-none hover:border-border-strong focus:border-accent focus:ring-3 focus:ring-accent/15',
                  hold && 'border-accent/50 bg-accent-soft/50',
                )}
              >
                <option value="">Alle hold</option>
                {holds.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <ChevronRight className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 rotate-90 text-fg-subtle" />
            </label>
          )}
          <Segmented
            value={layout}
            onChange={setLayout}
            className="shrink-0 [&>button]:px-2"
            options={[
              { value: 'list' as Layout, label: <span title="Liste" className="inline-flex"><List aria-hidden className="size-4" /><span className="sr-only">Liste</span></span> },
              { value: 'calendar' as Layout, label: <span title="Kalender" className="inline-flex"><CalendarDays aria-hidden className="size-4" /><span className="sr-only">Kalender</span></span> },
            ]}
          />
        </div>
      </div>

      <LectioFilters loaded={loaded} filters={filters} />

      {!data.assignments.length && past && onlyCurrent?.checked ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title={`Ingen aktuelle opgaver i ${termLabel(term!.year)}`}
            description="Lectio-filteret “Vis kun aktuelle” skjuler opgaverne fra et tidligere skoleår."
            action={
              <Button size="sm" disabled={filters.pending} onClick={() => filters.toggle(onlyCurrent)}>
                {filters.pending && <LoaderCircle className="animate-spin" />}
                Vis alle opgaver fra {termLabel(term!.year)}
              </Button>
            }
          />
        </Card>
      ) : !data.assignments.length ? (
        <Card>
          <EmptyState icon={<ClipboardList />} title={data.empty || 'Der er ingen opgaver'} description="Når dine lærere stiller opgaver i Lectio, dukker de op her." />
        </Card>
      ) : view === 'hidden' ? (
        visible.length ? (
          <GroupSection group="hidden" items={visible} now={now} onHide={hidden.toggle} hiddenIds={hidden.ids} />
        ) : (
          <Card>
            <EmptyState icon={<EyeOff />} title="Ingen skjulte opgaver" description="Skjul en opgave med øjet ud for den. Den ligger så her, så du kan finde den igen." />
          </Card>
        )
      ) : !visible.length ? (
        <Card>
          <EmptyState
            icon={<SearchX />}
            title="Ingen opgaver matcher"
            description="Prøv et andet søgeord eller vælg et andet hold."
            action={
              filtered && (
                <Button size="sm" onClick={() => { setSearch(''); setHold(''); }}>
                  <X /> Nulstil filtre
                </Button>
              )
            }
          />
        </Card>
      ) : !shown.length ? (
        <Card>
          <GroupEmpty group={view as ListGroup} />
        </Card>
      ) : layout === 'calendar' ? (
        <MonthCalendar items={view === 'all' ? visible : grouped[view]} now={now} />
      ) : (
        shown.map((g) => <GroupSection key={g} group={g} items={grouped[g]} now={now} onHide={hidden.toggle} hiddenIds={hidden.ids} />)
      )}
    </div>
  );
}

function GroupEmpty({ group }: { group: ListGroup }) {
  if (group === 'answered') return <EmptyState icon={<MessageSquareText />} title="Ingen nye svar" description="Opgaver, du har fået karakter eller feedback på den seneste uge, samles her." />;
  if (group === 'waiting') return <EmptyState icon={<Hourglass />} title="Du venter ikke på svar" description="Afleverede opgaver, som læreren endnu ikke har svaret på, samles her." />;
  if (group === 'missing') return <EmptyState icon={<PartyPopper />} title="Intet mangler" description="Du er helt med – der er ingen overskredne afleveringer." />;
  if (group === 'upcoming') return <EmptyState icon={<CheckCircle2 />} title="Ingen kommende opgaver" description="Der er ingen åbne afleveringer lige nu." />;
  return <EmptyState icon={<ClipboardList />} title="Intet afleveret endnu" description="Afleverede opgaver samles her." />;
}

/** Toggle one of Lectio's list filters: a postback, answered with the filtered list. */
function useFilterToggle(loaded: Loaded<AssignmentsData>) {
  const action = useLectioAction(loaded, read);
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  const toggle = (filter: AssignmentsData['filters'][number]) => {
    const input = filter.source;
    const next = !filter.checked;
    // serializeForm reads the checkbox state from the loaded document, so set it
    // there before posting back; restore it if Lectio does not answer.
    const set = (on: boolean) => {
      input.checked = on;
      if (on) input.setAttribute('checked', 'checked');
      else input.removeAttribute('checked');
    };
    set(next);
    // Lectio keeps the filter when going back to this year; remember to turn it on again then.
    if (!next && /CurrentExercise/i.test(input.id) && isPastTerm(getTerm())) markCurrentFilterOff();
    setPendingLabel(filter.label);
    action.mutate(
      { target: checkboxTarget(input), argument: '' },
      { onError: () => set(!next), onSettled: () => setPendingLabel(null) },
    );
  };
  return { toggle, pendingLabel, pending: action.isPending, error: action.error };
}

/** Lectio's own list filters ("Vis kun aktuelle", …) – each toggle is a postback. */
function LectioFilters({ loaded, filters }: { loaded: Loaded<AssignmentsData>; filters: ReturnType<typeof useFilterToggle> }) {
  const { toggle, pendingLabel, pending, error } = filters;
  if (!loaded.data.filters.length) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-medium text-fg-subtle">Lectio-filtre</span>
        {loaded.data.filters.map((f) => (
          <button
            key={f.label}
            type="button"
            role="switch"
            aria-checked={f.checked}
            disabled={pending}
            onClick={() => toggle(f)}
            className={cn(
              'inline-flex h-7 items-center gap-2 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors disabled:opacity-60',
              f.checked ? 'border-accent/30 bg-accent-soft text-accent-soft-fg' : 'border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg',
            )}
          >
            {pendingLabel === f.label ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <span aria-hidden className={cn('relative h-3.5 w-6 rounded-full transition-colors', f.checked ? 'bg-accent' : 'bg-surface-3 ring-1 ring-border-strong ring-inset')}>
                <span className={cn('absolute top-0.5 size-2.5 rounded-full bg-white shadow-sm transition-[left]', f.checked ? 'left-3' : 'left-0.5')} />
              </span>
            )}
            {f.label}
          </button>
        ))}
      </div>
      <InlineError error={error} />
    </div>
  );
}

type Section = ListGroup | 'hidden';
const groupStyle: Record<Section, { title: string; accent: string }> = {
  missing: { title: 'Mangler', accent: 'bg-danger' },
  answered: { title: 'Nyt svar · seneste uge', accent: 'bg-accent' },
  upcoming: { title: 'Kommende', accent: 'bg-info' },
  waiting: { title: 'Venter på svar', accent: 'bg-warning' },
  delivered: { title: 'Afleveret', accent: 'bg-success' },
  hidden: { title: 'Skjulte', accent: 'bg-fg-subtle' },
};

function GroupSection({ group, items, now, onHide, hiddenIds }: { group: Section; items: AssignmentItem[]; now: Date; onHide: (id: string) => void; hiddenIds: string[] }) {
  const style = groupStyle[group];
  return (
    <section aria-labelledby={`group-${group}`} className="animate-in">
      <h2 id={`group-${group}`} className="mb-2 flex items-center gap-2 px-1 text-[13px] font-semibold text-fg">
        <span aria-hidden className={cn('size-1.5 rounded-full', style.accent)} />
        {style.title}
        <span className="font-normal tabular-nums text-fg-subtle">{items.length}</span>
      </h2>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-border">
          {items.map((item, i) => {
            const id = exerciseId(item.href);
            return (
              <li key={(item.href || item.title) + i} className="group/row flex items-center">
                <div className="min-w-0 flex-1">
                  <AssignmentRow item={item} group={group === 'hidden' ? groupOf(item, now) : group} now={now} />
                </div>
                {id && <HideButton hidden={hiddenIds.includes(id)} title={item.title} onClick={() => onHide(id)} />}
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}

/** Outside the row's link, so it never opens the assignment. Shown on hover on wide screens. */
function HideButton({ hidden, title, onClick }: { hidden: boolean; title: string; onClick: () => void }) {
  const label = hidden ? `Vis ${title || 'opgaven'} igen` : `Skjul ${title || 'opgaven'}`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={hidden ? 'Vis igen' : 'Skjul opgaven'}
      className={cn(
        'mr-2 flex size-8 shrink-0 items-center justify-center rounded-lg text-fg-subtle transition-[opacity,color,background-color] hover:bg-surface-2 hover:text-fg focus-visible:opacity-100 sm:mr-3',
        !hidden && 'sm:opacity-0 sm:group-hover/row:opacity-100',
      )}
    >
      {hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
    </button>
  );
}

function AssignmentRow({ item, group, now }: { item: AssignmentItem; group: ListGroup; now: Date }) {
  const route = appRoute(item.href);
  const hours = hoursLabel(item.studentTime);
  const content = (
    <>
      <SubjectDot hold={item.hold} className="mt-1.5 sm:mt-0" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[14px] font-medium text-fg group-hover:text-accent-soft-fg">{item.title || 'Uden titel'}</span>
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-fg-muted">
          {item.hold && <span className="shrink-0">{item.hold}</span>}
          {item.note && (
            <>
              <span aria-hidden className="text-fg-subtle">·</span>
              <span className="min-w-0 truncate text-fg-subtle" title={item.note}>{item.note}</span>
            </>
          )}
          {/* On phones the deadline lives in the meta line. */}
          <span className="tabular-nums sm:hidden">
            <span aria-hidden className="mr-2 text-fg-subtle">·</span>
            {item.deadline ? `${fmtDate(item.deadline)} ${fmtTime(item.deadline)}` : item.deadlineText || 'Ingen frist'}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
          {group === 'upcoming' && <UrgencyBadge deadline={item.deadline} now={now} />}
          <StatusBadge kind={item.statusKind} label={item.status} overdue={group === 'missing'} />
          {item.grade && <span className="text-[12px] text-fg-muted">Karakter {item.grade}</span>}
        </div>
      </div>
      <div className="hidden w-[120px] shrink-0 text-right sm:block">
        {item.deadline ? (
          <>
            <div className="text-[13px] font-medium tabular-nums text-fg">{fmtDate(item.deadline)} <span className="text-fg-muted">{fmtTime(item.deadline)}</span></div>
            <div className="text-[12px] text-fg-subtle first-letter:uppercase">{deadlineHint(item.deadline, item.week, now)}</div>
          </>
        ) : (
          <div className="text-[13px] text-fg-subtle">{item.deadlineText || 'Ingen frist'}</div>
        )}
      </div>
      <div className="hidden w-[118px] shrink-0 justify-end sm:flex">{group === 'upcoming' && <UrgencyBadge deadline={item.deadline} now={now} />}</div>
      <div className="hidden w-[132px] shrink-0 flex-col items-end gap-0.5 sm:flex">
        <StatusBadge kind={item.statusKind} label={item.status} overdue={group === 'missing'} />
        {item.grade ? <span className="text-[11.5px] text-fg-muted">Karakter {item.grade}</span> : /lærer/i.test(item.awaiting) ? <span className="text-[11.5px] text-fg-subtle">Afventer lærer</span> : null}
      </div>
      <div className="hidden w-12 shrink-0 text-right text-[12.5px] tabular-nums text-fg-muted md:block" title="Elevtid">
        {hours ?? <span className="text-fg-subtle">–</span>}
      </div>
      {route && <ChevronRight className="hidden size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 sm:block" />}
    </>
  );
  const cls = 'group flex items-start gap-3 px-4 py-3 transition-colors sm:items-center sm:px-5';
  if (route) {
    return (
      <Link to={route} className={cn(cls, 'hover:bg-surface-2 focus-visible:bg-surface-2')}>
        {content}
      </Link>
    );
  }
  if (item.href) {
    return (
      <a href={item.href} target="_blank" rel="noreferrer" className={cn(cls, 'hover:bg-surface-2')}>
        {content}
      </a>
    );
  }
  return <div className={cls}>{content}</div>;
}

function ListSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Indlæser opgaver">
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-8 w-80 rounded-lg" />
        <div className="flex-1" />
        <Skeleton className="h-9 w-64 rounded-lg" />
      </div>
      {[4, 2].map((rows, s) => (
        <div key={s} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Card className="divide-y divide-border">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-3.5">
                <Skeleton className="size-2.5 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-1/5" />
                </div>
                <Skeleton className="hidden h-8 w-24 sm:block" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
