// Mere: every page that isn't a tab, grouped as in the extension's sidebar, plus what the
// sidebar keeps in its corners (profile, school year, notifications, search, theme, settings).
// Shown as the Mere tab's first page and, unfolded, as the menu beside the page (`pane`).
import { Link, useLocation } from 'react-router';
import { Bell, CalendarRange, ChevronDown, ChevronRight, ExternalLink, Moon, Palette, Search, Settings, Sun, SunMoon, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSettings, type Settings as AppSettings } from '@/lib/settings';
import { useLectioPage } from '@/lib/lectio/query';
import { PATHS } from '@/lib/lectio/paths';
import { useTermOptions } from '@/lib/lectio/useTerm';
import { useNotices } from '@/lib/sync/hooks';
import { originalLectioUrl } from '@/lib/takeover';
import { platformHost } from '@/lib/platform';
import { Avatar } from '@/components/ui/avatar';
import { NAV, NAV_PROFILE, NAV_SCHOOL, NAV_STUDY } from '@/app/nav-items';
import { readUser } from '@/app/UserBadge';
import { useYearSwitch } from '@/app/YearSwitcher';
import { runNav } from '@/app/mobile/nav-store';
import { useShell } from '@/app/mobile/shell-context';
import { openSection, rootTabOf } from '@/app/mobile/tabs';
import { ListGroup, RowContent, rowClass } from './list';

type Entry = { to: string; label: string; icon: LucideIcon };

// The tabs are one tap away already.
const PAGES: readonly Entry[] = NAV.filter((n) => !rootTabOf(n.to));
const OWN: readonly Entry[] = NAV_PROFILE.filter((n) => n.to !== '/profile');
const ROUTES = [...PAGES, ...NAV_PROFILE, ...NAV_STUDY, ...NAV_SCHOOL].map((n) => n.to).concat('/notifications', '/settings');

/** The menu row the page on screen belongs to: the longest route that is the page or leads to it. */
function activeRoute(pathname: string): string | undefined {
  if (pathname === '/more') return '/'; // beside the menu, Mere's own address shows Overblik
  return ROUTES.filter((to) => pathname === to || (to !== '/' && pathname.startsWith(`${to}/`))).sort((a, b) => b.length - a.length)[0];
}

const THEMES: Array<{ value: AppSettings['theme']; label: string; icon: LucideIcon }> = [
  { value: 'system', label: 'System', icon: SunMoon },
  { value: 'light', label: 'Lyst', icon: Sun },
  { value: 'dark', label: 'Mørkt', icon: Moon },
];

function ThemeRow() {
  const { settings, update } = useSettings();
  return (
    <div className={cn(rowClass, 'pr-2 active:bg-transparent')}>
      <RowContent icon={Palette} label="Tema" chevron={false} />
      <div role="radiogroup" aria-label="Tema" className="flex shrink-0 rounded-xl bg-surface-3/70 p-0.5">
        {THEMES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={settings.theme === value}
            aria-label={label}
            onClick={() => update({ theme: value })}
            className={cn('flex h-10 w-11 items-center justify-center rounded-[10px] transition-colors', settings.theme === value ? 'bg-surface text-fg shadow-card ring-1 ring-border' : 'text-fg-subtle')}
          >
            <Icon className="size-[18px]" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Lectio's school-year menu. Only there when Lectio offers more than one year. */
function YearRow() {
  const term = useTermOptions();
  const { go, pending, error } = useYearSwitch();
  if (!term || term.options.length < 2) return null;
  return (
    <label className={cn(rowClass, 'relative flex-wrap py-1 active:bg-transparent')}>
      <RowContent icon={CalendarRange} label="Skoleår" chevron={false} />
      <span className="relative shrink-0">
        <select
          value={term.year}
          disabled={pending}
          onChange={(e) => go(Number(e.target.value))}
          className="h-10 appearance-none rounded-lg border border-border bg-surface pr-8 pl-3 font-medium text-fg tabular-nums outline-none focus:border-accent disabled:opacity-60"
        >
          {term.options.map((o) => (
            <option key={o.year} value={o.year}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-fg-subtle" />
      </span>
      {error && <p className="w-full pb-1.5 text-[13px] text-danger-soft-fg">{error.message}</p>}
    </label>
  );
}

export function MoreMenu({ pane }: { pane?: boolean }) {
  const { settings } = useSettings();
  const { nav } = useShell();
  const { pathname } = useLocation();
  const { unread } = useNotices();
  const user = useLectioPage(PATHS.home, readUser, { staleTime: 10 * 60_000 });
  const name = user.data?.data.name || 'Elev';
  const active = pane ? activeRoute(pathname) : undefined;

  // Picking a page replaces what Mere was showing (see openSection), so the row decides how to navigate, not the link.
  const row = (to: string, content: React.ReactNode) => (
    <Link
      key={to}
      to={to}
      aria-current={active === to ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault();
        runNav(openSection(nav, to));
      }}
      className={cn(rowClass, active === to && 'bg-surface-2')}
    >
      {content}
    </Link>
  );
  const rows = (items: readonly Entry[]) => items.map(({ to, label, icon }) => row(to, <RowContent icon={icon} label={label} active={active === to} />));
  const openLectio = () => {
    const url = originalLectioUrl(settings.school!.id);
    const host = platformHost();
    if (host) void host.openUrl(url);
    else window.open(url, '_blank', 'noreferrer');
  };

  return (
    <div className={cn(pane && 'px-3 pt-3 [--row:44px]')}>
      <Link
        to="/search"
        className="mb-5 flex h-11 items-center gap-2.5 rounded-xl border border-border bg-surface px-3.5 text-[15px] text-fg-subtle shadow-card transition-colors active:bg-surface-2"
      >
        <Search className="size-[18px] shrink-0" />
        <span className="truncate">{pane ? 'Søg…' : 'Søg i sider, opgaver og beskeder…'}</span>
      </Link>
      {/* Unfolded in portrait there is room for two columns of groups; beside a page there is one. */}
      <div className={cn(!pane && 'fold:columns-2 fold:gap-5')}>
        <ListGroup>
          {row(
            '/profile',
            <>
              <Avatar name={name} src={user.data?.data.photo} size={40} zoom={false} className="my-2.5" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className={cn('block truncate text-[15.5px] font-medium', active === '/profile' && 'text-accent-soft-fg')}>{name}</span>
                <span className="mt-0.5 block truncate text-[13px] text-fg-subtle">{settings.school?.name}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-subtle/70" />
            </>,
          )}
          {rows(OWN)}
        </ListGroup>
        <ListGroup>{rows(PAGES)}</ListGroup>
        <ListGroup label="Studie">{rows(NAV_STUDY)}</ListGroup>
        <ListGroup label="Skolen">{rows(NAV_SCHOOL)}</ListGroup>
        <ListGroup label="Lectiomizer">
          {row(
            '/notifications',
            <RowContent
              icon={Bell}
              label="Notifikationer"
              active={active === '/notifications'}
              trailing={unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11.5px] font-semibold text-accent-fg tabular-nums">{unread > 99 ? '99+' : unread}</span>}
            />,
          )}
          <YearRow />
          <ThemeRow />
          {row('/settings', <RowContent icon={Settings} label="Indstillinger" active={active === '/settings'} />)}
          {settings.school && (
            <button type="button" onClick={openLectio} className={rowClass}>
              <RowContent icon={ExternalLink} label="Original Lectio" chevron={false} />
            </button>
          )}
        </ListGroup>
      </div>
    </div>
  );
}
