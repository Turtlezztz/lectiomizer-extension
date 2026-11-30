import { NavLink } from 'react-router';
import { readMe } from '@/lib/lectio/readers/thread.js';
import { useLectioPage } from '@/lib/lectio/query';
import { PATHS } from '@/lib/lectio/paths';
import { useSettings } from '@/lib/settings';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/cn';

export function readUser(doc: Document) {
  return readMe(doc) as { ids: string[]; name: string; photo: string | null };
}

/** The student's name and photo; opens their profile. */
export function UserBadge({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { settings } = useSettings();
  const { data } = useLectioPage(PATHS.home, readUser, { staleTime: 10 * 60_000 });
  const name = data?.data.name || 'Elev';
  return (
    <NavLink
      to="/profile"
      onClick={onNavigate}
      title={collapsed ? `${name} – profil` : 'Din profil'}
      aria-label={collapsed ? `${name} – profil` : undefined}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'bg-surface shadow-card ring-1 ring-border' : 'hover:bg-surface-3/60',
        )
      }
    >
      <Avatar name={name} src={data?.data.photo} size={30} zoom={false} />
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-medium text-fg">{name}</div>
          <div className="truncate text-[12px] text-fg-subtle">{settings.school?.name}</div>
        </div>
      )}
    </NavLink>
  );
}
