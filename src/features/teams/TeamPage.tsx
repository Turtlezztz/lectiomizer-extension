import { useMemo, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { Popover } from 'radix-ui';
import { ArrowLeft, ArrowUpRight, BookMarked, BookOpen, CalendarRange, ChevronDown, Ellipsis, ExternalLink, FolderOpen, GraduationCap, Layers, Link2, Mail, Pencil, PieChart, Presentation, Users } from 'lucide-react';
import { Page } from '@/components/ui/page';
import { Card, CardHeader } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { clearOfBars, isMobile } from '@/lib/platform';
import { canGoBack, useBack } from '@/lib/nav';
import { subjectColor, useSubjectLabel, useSubjectLinks } from '@/lib/subjects';
import { SubjectEditor } from '@/features/settings/SubjectColors';
import { WeekSchedule } from '@/features/schedule/SchedulePage';
import { useDarkClass } from '@/features/schedule/hooks';
import { compareText } from '@/features/people/directory';
import { teamMembersPath, teamSchedulePath, useTeamMembers, type Team, type TeamMember } from './teams';
import { groupMembersPath, groupRoute, type Group } from '@/features/groups/groups';
import { StudyView } from './StudyView';
import { ActivitiesView } from './ActivitiesView';
import { teamActivitiesPath } from './activities';
import { Materials, ModuleAccountView, PhaseList, TeamDescription, TeamStudyPlan } from './HoldViews';
import { holdBooksPath, holdDocumentsRoute, holdMessagesRoute, materialsPath, memberSchedulePath, moduleAccountPath, phaseListPath, teamDescriptionPath, teamStudyPlanPath } from './hold-pages';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/features/messages/parts';
import { cn } from '@/lib/cn';

// Lectio's tabs on a hold. Skema, Studieplan, Aktiviteter and Lærere-Elever are always shown;
// the rest sit under "Mere". Studieplan has its own three tabs, like in Lectio.
type Tab = 'skema' | 'kalender' | 'liste' | 'beskrivelse' | 'aktiviteter' | 'deltagere' | 'medlemsskema' | 'materialer' | 'modulregnskab' | 'laesning';
const TABS: Tab[] = ['skema', 'kalender', 'liste', 'beskrivelse', 'aktiviteter', 'deltagere', 'medlemsskema', 'materialer', 'modulregnskab', 'laesning'];
const PLAN_TABS: Tab[] = ['kalender', 'liste', 'beskrivelse'];
const PLAN_LABELS: Array<[Tab, string]> = [['kalender', 'Kalender'], ['liste', 'Liste'], ['beskrivelse', 'Undervisningsbeskrivelse']];
// Groups are holdelements too. Lectio links a group's lessons to its Aktiviteter page, but the other hold pages
// aren't known to exist for groups: they keep Skema, Aktiviteter and Lærere-Elever.
const GROUP_TABS: Tab[] = ['skema', 'aktiviteter', 'deltagere'];
const MORE_LABELS: Partial<Record<Tab, string>> = { medlemsskema: 'Medlemsskema', materialer: 'Materialer', modulregnskab: 'Modulregnskab', laesning: 'Eksamenslæsning' };

// Below Tailwind's `sm` the Lærere-Elever tab moves into the Mere menu, which then marks itself as the current tab.
const NARROW = '(max-width: 39.999rem)';
const subscribeNarrow = (onChange: () => void) => {
  const media = matchMedia(NARROW);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => matchMedia(NARROW).matches, () => false);

/** A hold, or with kind="gruppe" a group: both are holdelements with the same pages. */
export default function TeamPage({ kind = 'hold' }: { kind?: 'hold' | 'gruppe' }) {
  useDarkClass();
  const { id = '' } = useParams();
  const school = useSchoolId();
  const isGroup = kind === 'gruppe';
  const listRoute = isGroup ? '/groups' : '/teams';
  const back = useBack(listRoute);
  const [params, setParams] = useSearchParams();
  // Eksamenslæsning follows a subject's studieplan, which groups don't have.
  const tab: Tab = (isGroup ? GROUP_TABS : TABS).find((t) => t !== 'skema' && t === params.get('vis')) ?? 'skema';
  const setTab = (t: Tab) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (t === 'skema') next.delete('vis');
        else next.set('vis', t);
        return next;
      },
      { replace: true },
    );

  // The list is usually cached already; it gives the subject without an extra request.
  const client = useQueryClient();
  const team = isGroup ? undefined : client.getQueryData<Team[]>(['lectio-teams', school])?.find((t) => t.id === id);
  const group = isGroup ? client.getQueryData<Group[]>(['lectio-groups', school])?.find((g) => g.id === id) : undefined;
  const membersPath = isGroup ? groupMembersPath(id) : teamMembersPath(id);
  const members = useTeamMembers(id, membersPath);
  const name = team?.name || group?.name || members.data?.data.title || '';
  const color = subjectColor(name);
  const subjectLabel = useSubjectLabel()(name);
  const subjectLinks = useSubjectLinks(name);
  // Subject names, colours and links belong to holds; a group is shown as Lectio names it.
  const label = isGroup ? name : subjectLabel;
  const links = isGroup ? [] : subjectLinks;
  const base = teamSchedulePath(id);
  const holdId = members.data?.data.holdId ?? null;
  const documentsId = members.data?.data.hasDocuments ? holdId : null;
  const booksId = members.data?.data.hasBooks ? holdId : null;
  const messageFolder = members.data?.data.messageFolder ?? null;
  // Until the members page has been read (loading, or it failed) the links are unknown: they stay, disabled.
  const tabsUnknown = !members.data;
  const lectioPaths: Record<Tab, string> = {
    skema: base,
    kalender: teamStudyPlanPath(id),
    liste: phaseListPath(id),
    beskrivelse: teamDescriptionPath(id),
    aktiviteter: teamActivitiesPath(id),
    deltagere: membersPath,
    medlemsskema: memberSchedulePath(id),
    materialer: materialsPath(id),
    modulregnskab: moduleAccountPath(id),
    laesning: base,
  };
  const lectioPath = lectioPaths[tab];
  const lectioHref = pageUrl(school, lectioPath);
  const inPlan = PLAN_TABS.includes(tab);
  const narrow = useNarrow();
  const moreLabel = MORE_LABELS[tab] ?? (narrow && tab === 'deltagere' ? 'Lærere-Elever' : undefined);
  const teachers = members.data?.data.teachers ?? [];
  const students = members.data?.data.students ?? [];

  const location = useLocation();
  // Lectio links groups like holds (type=holdelement); show them on the group page.
  if (!isGroup && members.data?.data.isGroup) return <Navigate replace to={groupRoute(id) + location.search} state={location.state} />;

  return (
    <Page wide>
      <div className="mb-4 flex items-center justify-between gap-3 mobile:mb-2 mobile:justify-end">
        <Button variant="ghost" size="sm" asChild className="-ml-2.5 text-fg-muted mobile:hidden">
          <Link to={listRoute} onClick={back}>
            <ArrowLeft /> {canGoBack() ? 'Tilbage' : isGroup ? 'Grupper' : 'Hold'}
          </Link>
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <a href={lectioHref} target="_blank" rel="noreferrer">
            <ExternalLink /> Åbn i Lectio
          </a>
        </Button>
      </div>

      <Card className="mb-6 overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
          {isGroup ? (
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-surface-2 text-fg-muted">
              <Users className="size-7" />
            </span>
          ) : (
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl" style={{ background: color.bg, color: color.fg }}>
              <Layers className="size-7" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="mb-1 text-[12.5px] font-medium text-fg-subtle">
              {isGroup ? 'Gruppe' : `Hold${label !== name ? ` · ${name}` : team?.subject ? ` · ${team.subject}` : ''}`}
            </div>
            {name ? (
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-[26px] leading-tight font-semibold tracking-[-0.025em] text-fg">{label}</h1>
                {!isGroup && <CustomizeButton hold={name} />}
              </div>
            ) : (
              <Skeleton className="h-8 w-56" />
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {members.isPending ? (
                <Skeleton className="h-5 w-40" />
              ) : members.data ? (
                <>
                  <Badge tone="outline">
                    <Presentation /> {teachers.length} {teachers.length === 1 ? 'lærer' : 'lærere'}
                  </Badge>
                  <Badge tone="outline">
                    <Users /> {students.length} {students.length === 1 ? 'elev' : 'elever'}
                  </Badge>
                  {teachers.length > 0 && <span className="truncate text-[13px] text-fg-muted">{teachers.map((t) => t.name).join(', ')}</span>}
                </>
              ) : null}
            </div>
            {links.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    title={l.url}
                    className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-[12.5px] font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
                  >
                    <Link2 className="size-3.5" /> {l.label}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      {isGroup ? (
        <div className="mb-4">
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'skema', label: 'Skema' },
              { value: 'aktiviteter', label: 'Aktiviteter' },
              { value: 'deltagere', label: 'Lærere-Elever', count: members.data ? teachers.length + students.length : undefined },
            ]}
          />
        </div>
      ) : (
      <div className="mb-4">
        <Segmented<Tab>
          value={inPlan ? 'kalender' : tab}
          onChange={setTab}
          className="max-w-full whitespace-nowrap max-lg:[&>button]:px-2.5 max-sm:flex max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:justify-center max-sm:[&>button]:px-1.5"
          options={[
            { value: 'skema', label: 'Skema' },
            { value: 'kalender', label: 'Studieplan' },
            { value: 'aktiviteter', label: 'Aktiviteter' },
            // On phones it lives in Mere instead: a hidden tab here would still be the selected one the thumb measures.
            ...(narrow ? [] : [{ value: 'deltagere' as Tab, label: 'Lærere-Elever', count: members.data ? teachers.length + students.length : undefined }]),
          ]}
        >
          <Menu>
            <MenuTrigger asChild>
              <button
                type="button"
                role="tab"
                aria-selected={!!moreLabel}
                aria-label={moreLabel ? `Mere: ${moreLabel}` : 'Mere'}
                className={cn('relative inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[13px] font-medium transition-colors mobile:h-10 mobile:text-[14.5px] max-sm:justify-center max-sm:px-3', moreLabel ? 'text-fg' : 'text-fg-muted hover:text-fg')}
              >
                <span className="hidden lg:inline">{moreLabel ?? 'Mere'}</span>
                <ChevronDown className="hidden size-3.5 lg:block" />
                <Ellipsis className="size-4 lg:hidden" />
              </button>
            </MenuTrigger>
            <MenuContent>
              {narrow && <MenuItem onSelect={() => setTab('deltagere')}><Users /> Lærere-Elever</MenuItem>}
              <MenuItem onSelect={() => setTab('medlemsskema')}><CalendarRange /> Medlemsskema</MenuItem>
              <MenuItem onSelect={() => setTab('materialer')}><BookMarked /> Materialer</MenuItem>
              <MenuItem onSelect={() => setTab('modulregnskab')}><PieChart /> Modulregnskab</MenuItem>
              <MenuItem onSelect={() => setTab('laesning')}><GraduationCap /> Eksamenslæsning</MenuItem>
              {(tabsUnknown || documentsId || messageFolder || booksId) && <MenuSeparator />}
              {/* Read from Lectio's hold tabs on the members page: disabled until it is read, left out if Lectio didn't show them. */}
              {documentsId ? (
                <MenuItem asChild>
                  <Link to={holdDocumentsRoute(documentsId)}><FolderOpen /> Dokumenter <ArrowUpRight className="ml-auto" /></Link>
                </MenuItem>
              ) : (
                tabsUnknown && <MenuItem disabled><FolderOpen /> Dokumenter</MenuItem>
              )}
              {messageFolder ? (
                <MenuItem asChild>
                  <Link to={holdMessagesRoute(messageFolder)}><Mail /> Beskeder <ArrowUpRight className="ml-auto" /></Link>
                </MenuItem>
              ) : (
                tabsUnknown && <MenuItem disabled><Mail /> Beskeder</MenuItem>
              )}
              {booksId ? (
                <MenuItem asChild>
                  <a href={pageUrl(school, holdBooksPath(booksId))} target="_blank" rel="noreferrer"><BookOpen /> Bøger <ExternalLink className="ml-auto" /></a>
                </MenuItem>
              ) : (
                tabsUnknown && <MenuItem disabled><BookOpen /> Bøger</MenuItem>
              )}
            </MenuContent>
          </Menu>
        </Segmented>
        {inPlan && (
          <div role="tablist" aria-label="Studieplan" className="mt-3 ml-0.5 flex gap-4 overflow-x-auto text-[13px] whitespace-nowrap mobile:text-[14.5px]">
            {PLAN_LABELS.map(([t, l]) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn('border-b-2 py-1 font-medium transition-colors', tab === t ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg')}
              >
                {l}
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {tab === 'aktiviteter' ? (
        <ActivitiesView key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'kalender' ? (
        <TeamStudyPlan key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'liste' ? (
        <PhaseList key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'beskrivelse' ? (
        <TeamDescription key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'materialer' ? (
        <Materials key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'modulregnskab' ? (
        <ModuleAccountView key={id} teamId={id} lectioHref={lectioHref} />
      ) : tab === 'medlemsskema' ? (
        <WeekSchedule base={memberSchedulePath(id)} eyebrow={`Medlemmernes skema for ${name || (isGroup ? 'gruppen' : 'holdet')}`} emptyText={(week) => `Medlemmerne har ingen moduler i uge ${week}.`} />
      ) : tab === 'laesning' ? (
        <StudyView teamId={id} name={label || name} lectioHref={pageUrl(school, base)} />
      ) : tab === 'skema' ? (
        <WeekSchedule base={base} eyebrow={`Skema for ${name || (isGroup ? 'gruppen' : 'holdet')}`} emptyText={(week) => `${isGroup ? 'Gruppen' : 'Holdet'} har ingen moduler i uge ${week}.`} />
      ) : members.isPending ? (
        <MembersSkeleton />
      ) : members.error ? (
        <Card>
          <ErrorState error={members.error} onRetry={() => members.refetch()} href={pageUrl(school, membersPath)} />
        </Card>
      ) : !teachers.length && !students.length ? (
        <Card>
          <EmptyState icon={<Users />} title="Ingen deltagere" description={`Lectio viste ingen lærere eller elever på ${isGroup ? 'gruppen' : 'holdet'}.`} />
        </Card>
      ) : (
        <div className="space-y-5">
          {teachers.length > 0 && <MemberCard title="Lærere" icon={<Presentation />} members={teachers} />}
          {students.length > 0 && <MemberCard title="Elever" icon={<GraduationCap />} members={students} />}
        </div>
      )}
    </Page>
  );
}

function MemberCard({ title, icon, members }: { title: string; icon: React.ReactNode; members: TeamMember[] }) {
  const sorted = useMemo(() => [...members].sort((a, b) => compareText(a.code, b.code) || compareText(a.name, b.name)), [members]);
  return (
    <Card className="overflow-hidden">
      <CardHeader title={`${title} (${members.length})`} icon={icon} />
      <ul className="-mb-px grid border-t border-border sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((m) => (
          <li key={`${m.kind}${m.id}`} className="border-b border-border">
            <Link to={`${m.kind === 'elev' ? '/students' : '/teachers'}/${encodeURIComponent(m.id)}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/70">
              <Avatar name={m.name} src={m.photo} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-medium text-fg">{m.name}</div>
                <div className="truncate text-[12px] text-fg-subtle tabular-nums">{[m.code, m.line].filter(Boolean).join(' · ')}</div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MembersSkeleton() {
  return (
    <Card className="grid sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Indlæser">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </Card>
  );
}

/** Own name, colour and links for the hold's subject (the same values as in Indstillinger). */
function CustomizeButton({ hold }: { hold: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Tilpas navn, farve og links" title="Tilpas navn, farve og links" className="shrink-0 text-fg-subtle">
          <Pencil className="size-3.5" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={clearOfBars(isMobile ? 8 : 0)} className="z-50 w-[288px] animate-pop rounded-xl border border-border bg-surface p-3 shadow-pop mobile:max-h-[var(--radix-popover-content-available-height)] mobile:w-[320px] mobile:max-w-[calc(100vw-16px)] mobile:overflow-y-auto">
          <SubjectEditor hold={hold} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
