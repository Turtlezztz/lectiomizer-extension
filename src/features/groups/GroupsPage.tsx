import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, ExternalLink, Search, SearchX, Users, X } from 'lucide-react';
import { Page, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { pageUrl } from '@/lib/lectio/paths';
import { useSchoolId } from '@/lib/lectio/query';
import { groupGroups, groupRoute, GROUP_KINDS, GROUPS_PATH, searchGroups, useGroups, type Group, type GroupKind } from './groups';
import { isMobile } from '@/lib/platform';

/** Every group at the school, like Hold: search, a kind filter, and each group's schedule and members. */
export default function GroupsPage() {
  const school = useSchoolId();
  const groups = useGroups();
  const lectioUrl = pageUrl(school, GROUPS_PATH);
  const count = groups.data?.length;

  return (
    <Page wide>
      <PageHeader
        title="Grupper"
        description={count != null ? `${count} ${count === 1 ? 'gruppe' : 'grupper'} på skolen` : 'Klubber, udvalg, klasser og årgange, med skema, lærere og elever'}
        actions={
          <Button variant="ghost" size="sm" asChild>
            <a href={lectioUrl} target="_blank" rel="noreferrer">
              <ExternalLink /> Åbn i Lectio
            </a>
          </Button>
        }
      />
      {groups.isPending ? (
        <GroupsSkeleton />
      ) : groups.error ? (
        <Card>
          <ErrorState error={groups.error} onRetry={() => groups.refetch()} href={lectioUrl} />
        </Card>
      ) : !groups.data.length ? (
        <Card>
          <EmptyState icon={<Users />} title="Ingen grupper" description="Lectio viste ingen grupper for din skole." />
        </Card>
      ) : (
        <GroupList groups={groups.data} />
      )}
    </Page>
  );
}

function GroupList({ groups }: { groups: Group[] }) {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const kind = (GROUP_KINDS.find((k) => k.kind === params.get('type'))?.kind ?? '') as GroupKind | '';
  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const kinds = useMemo(() => GROUP_KINDS.filter((k) => groups.some((g) => g.kind === k.kind)), [groups]);
  const visible = useMemo(() => searchGroups(kind ? groups.filter((g) => g.kind === kind) : groups, query), [groups, kind, query]);
  const sections = useMemo(() => groupGroups(visible), [visible]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            // Not in the phone app: focus would raise the keyboard over the list.
            autoFocus={!isMobile}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setParam('q', e.target.value || null);
            }}
            placeholder="Søg efter gruppe, klub eller klasse…"
            aria-label="Søg efter gruppe, klub eller klasse"
            className="pl-9"
          />
          {query && (
            <button type="button" aria-label="Ryd søgning" onClick={() => (setQuery(''), setParam('q', null))} className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {kinds.length > 1 && (
          <Select value={kind} onChange={(e) => setParam('type', e.target.value || null)} aria-label="Type" className="w-52">
            <option value="">Alle typer</option>
            {kinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </Select>
        )}
      </div>

      {(query || kind) && (
        <p className="text-[13px] text-fg-muted tabular-nums">
          {visible.length} {visible.length === 1 ? 'gruppe' : 'grupper'}
        </p>
      )}

      {sections.length ? (
        <div className="space-y-5">
          {sections.map((s) => (
            <section key={s.kind}>
              <h2 className="mb-2 flex items-baseline gap-2 px-1 text-[13px] font-semibold text-fg">
                {s.label}
                <span className="text-[12px] font-normal text-fg-subtle">{s.description}</span>
                <span className="text-[12px] font-normal text-fg-subtle tabular-nums">· {s.groups.length}</span>
              </h2>
              <Card className="overflow-hidden">
                <ul className="-mb-px grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {s.groups.map((g) => (
                    <GroupRow key={g.id} group={g} />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState icon={<SearchX />} title={query ? `Ingen grupper matcher “${query}”` : 'Ingen grupper'} description="Prøv et andet navn, en klub eller en klasse." />
        </Card>
      )}
    </div>
  );
}

function GroupRow({ group }: { group: Group }) {
  return (
    <li className="border-b border-border">
      <Link to={groupRoute(group.id)} title={group.name} className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/70">
        <span aria-hidden className="h-6 w-1 shrink-0 rounded-full bg-border-strong" />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-fg">{group.name}</span>
        <ChevronRight className="size-4 shrink-0 text-fg-subtle opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 mobile:opacity-100" />
      </Link>
    </li>
  );
}

function GroupsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Indlæser">
      <div className="flex gap-2">
        <Skeleton className="h-9 flex-1" />
        <Skeleton className="h-9 w-52" />
      </div>
      {Array.from({ length: 3 }, (_, s) => (
        <div key={s} className="space-y-2">
          <Skeleton className="h-4 w-32" />
          <Card className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="h-6 w-1 rounded-full" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
