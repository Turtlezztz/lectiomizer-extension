import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { Check, ExternalLink, HandHelping, IdCard, Layers, UserRound, Users } from 'lucide-react';
import { Page } from '@/components/ui/page';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useLectioAction, useLectioPage, useSchoolId } from '@/lib/lectio/query';
import { PATHS, pageUrl } from '@/lib/lectio/paths';
import { readHoldsAndGroups, readProfilePage } from '@/lib/lectio/readers/student.js';
import { useSettings } from '@/lib/settings';
import { readUser } from '@/app/UserBadge';
import { teamRoute } from '@/features/teams/teams';
import { groupRoute } from '@/features/groups/groups';
import { StudentCardView } from '@/features/studentcard/StudentCardView';
import { SpsView } from '@/features/sps/SpsView';
import { cn } from '@/lib/cn';

export interface ProfileField {
  label: string;
  name: string;
  value: string;
  type: 'text' | 'tel' | 'email';
  maxLength: number | null;
  hint: string;
}

export interface ProfileData {
  details: Array<{ label: string; value: string }>;
  fields: ProfileField[];
  save: Element | null;
  className: string;
  errors: string[];
}

interface HoldRef {
  id: string;
  name: string;
}

const readProfile = readProfilePage as (doc: Document) => ProfileData;
const readHolds = readHoldsAndGroups as (doc: Document) => { teams: HoldRef[]; groups: HoldRef[] };

const TABS = [
  { id: '', label: 'Oplysninger', icon: UserRound },
  { id: 'groups', label: 'Hold og grupper', icon: Layers },
  { id: 'studentcard', label: 'Studiekort', icon: IdCard },
  { id: 'sps', label: 'SPS', icon: HandHelping },
] as const;

type TabId = (typeof TABS)[number]['id'];

/** The student's own page: Lectio's Profil, their teams and groups, Studiekort and SPS. */
export default function ProfilePage() {
  const { tab = '' } = useParams();
  const current = (TABS.some((t) => t.id === tab) ? tab : '') as TabId;
  const school = useSchoolId();
  const { settings } = useSettings();
  const me = useLectioPage(PATHS.home, readUser, { staleTime: 10 * 60_000 }).data?.data;
  const profile = useLectioPage(PATHS.profile, readProfile);
  const name = me?.name || 'Elev';
  const className = profile.data?.data.className;
  const lectioPath = current === 'studentcard' ? PATHS.studentCard : current === 'sps' ? PATHS.sps : current === 'groups' ? PATHS.home : PATHS.profile;

  return (
    <Page>
      <header data-tour="header" className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar name={name} src={me?.photo} size={72} className="ring-2 ring-surface shadow-card" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[26px] leading-tight font-semibold tracking-[-0.025em] text-fg">{name}</h1>
          <p className="mt-1 text-[14px] text-fg-muted">{[className && `Klasse ${className}`, settings.school?.name].filter(Boolean).join(' · ')}</p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <a href={pageUrl(school, lectioPath)} target="_blank" rel="noreferrer">
            <ExternalLink /> Åbn i Lectio
          </a>
        </Button>
      </header>

      <nav aria-label="Profil" className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-border px-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <NavLink
            key={id}
            to={id ? `/profile/${id}` : '/profile'}
            end
            replace
            className={({ isActive }) =>
              cn(
                '-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-[13.5px] font-medium transition-colors',
                isActive ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg',
              )
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>

      {current === '' && <DetailsTab />}
      {current === 'groups' && <GroupsTab />}
      {current === 'studentcard' && <StudentCardView />}
      {current === 'sps' && <SpsView />}
    </Page>
  );
}

function DetailsTab() {
  const school = useSchoolId();
  const { data: loaded, isPending, error, refetch } = useLectioPage(PATHS.profile, readProfile);
  const save = useLectioAction(loaded, readProfile);
  const data = loaded?.data;
  const initial = useMemo(() => Object.fromEntries((data?.fields ?? []).map((f) => [f.name, f.value])), [data]);
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [saved, setSaved] = useState(false);
  // A newer copy of the page (a save, or a refetch when the window gets focus again) updates
  // the fields the student hasn't touched; what they're typing stays.
  const shown = useRef(initial);
  useEffect(() => {
    const before = shown.current;
    shown.current = initial;
    setValues((v) => Object.fromEntries(Object.entries(initial).map(([k, x]) => [k, k in v && v[k] !== (before[k] ?? '') ? v[k] : x])));
  }, [initial]);
  const dirty = Object.keys(initial).some((k) => (values[k] ?? '') !== initial[k]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!data?.save) return;
    setSaved(false);
    save.mutate(
      { element: data.save, fields: values },
      {
        onSuccess: (next) => {
          const ok = !next.data.errors.length;
          setSaved(ok);
          // Saved: show the fields as Lectio now has them.
          if (ok) setValues(Object.fromEntries(next.data.fields.map((f) => [f.name, f.value])));
        },
      },
    );
  };

  if (isPending) {
    return (
      <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Indlæser profil">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (error && !data) {
    return (
      <Card>
        <ErrorState error={error} onRetry={() => refetch()} href={pageUrl(school, PATHS.profile)} />
      </Card>
    );
  }
  if (!data) return null;

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <Card>
        <CardHeader title="Mine oplysninger" description="Navn og adresse vedligeholdes af skolen." />
        <CardBody>
          <dl className="divide-y divide-border text-[13.5px]">
            {data.details.map((d) => (
              <div key={d.label} className="flex gap-4 py-2">
                <dt className="w-28 shrink-0 text-fg-subtle">{d.label}</dt>
                <dd className={cn('min-w-0 break-words', d.value ? 'text-fg' : 'text-fg-subtle')}>{d.value || '–'}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Kontakt" description="Skolen bruger disse oplysninger til at kontakte dig." />
        <CardBody>
          <form onSubmit={submit} className="space-y-4">
            {data.fields.map((f) => (
              <label key={f.name} className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-fg">{f.label}</span>
                <Input
                  type={f.type}
                  inputMode={f.type === 'tel' ? 'tel' : undefined}
                  autoComplete="off"
                  maxLength={f.maxLength ?? undefined}
                  value={values[f.name] ?? ''}
                  onChange={(e) => {
                    setSaved(false);
                    setValues((v) => ({ ...v, [f.name]: e.target.value }));
                  }}
                  disabled={save.isPending || !!loaded?.offline}
                />
                {f.hint && <span className="mt-1 block text-[12px] text-fg-subtle">{f.hint}</span>}
              </label>
            ))}
            {(data.errors.length > 0 || save.error) && (
              <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-soft-fg">
                {save.error instanceof Error ? save.error.message : data.errors.join(' ')}
              </div>
            )}
            <div className="flex items-center justify-end gap-3">
              {saved && !dirty && (
                <span className="inline-flex items-center gap-1.5 text-[13px] text-success" role="status">
                  <Check className="size-4" /> Gemt i Lectio
                </span>
              )}
              {dirty && (
                <Button variant="ghost" onClick={() => setValues(initial)} disabled={save.isPending}>
                  Fortryd
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={!dirty || !data.save || save.isPending}>
                {save.isPending ? 'Gemmer…' : 'Gem'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}

function GroupsTab() {
  const school = useSchoolId();
  const { data: loaded, isPending, error, refetch } = useLectioPage(PATHS.home, readHolds, { staleTime: 10 * 60_000 });
  if (isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Indlæser hold og grupper">
        <Skeleton className="h-40" />
        <Skeleton className="h-28" />
      </div>
    );
  }
  if (error) {
    return (
      <Card>
        <ErrorState error={error} onRetry={() => refetch()} href={pageUrl(school, PATHS.home)} />
      </Card>
    );
  }
  const { teams = [], groups = [] } = loaded?.data ?? {};
  if (!teams.length && !groups.length) {
    return (
      <Card>
        <EmptyState icon={<Layers />} title="Ingen hold eller grupper" description="Lectio viser ingen hold eller grupper for dig i det valgte skoleår." />
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <HoldList title="Hold" description="Dine fag og hold" icon={<Layers />} items={teams} route={teamRoute} />
      <HoldList title="Grupper" description="Årgange, klasser, klubber og andre grupper" icon={<Users />} items={groups} route={groupRoute} />
    </div>
  );
}

function HoldList({ title, description, icon, items, route }: { title: string; description: string; icon: ReactNode; items: HoldRef[]; route: (id: string) => string }) {
  if (!items.length) return null;
  return (
    <Card>
      <CardHeader title={title} description={`${description} · ${items.length}`} icon={icon} />
      <CardBody>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((h) => (
            <li key={h.id}>
              <Link
                to={route(h.id)}
                className="flex h-11 items-center gap-3 rounded-lg border border-border bg-surface px-3 text-[13.5px] font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface-2"
              >
                <span className="truncate">{h.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
