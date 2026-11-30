// A hold or group Lectio names only in text (a lesson's "Hold", a person's
// holds, a message's recipients): a link to its schedule in the app once
// Avanceret skema's search data has an id for the name, plain otherwise.
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { holdRouteFor, useHoldIndex } from './groups';

/** The route for a name; `kind` is Lectio's "Gruppe", "Hold" or "Klasse", or '' to try groups, then holds. */
export function useHoldRoute(name: string, kind = ''): string | null {
  const index = useHoldIndex(!!name);
  return index.data && name ? holdRouteFor(index.data, kind, name) : null;
}

export function HoldLink({
  name,
  kind = '',
  className,
  linkClassName,
  style,
  title,
  onNavigate,
  children,
}: {
  name: string;
  kind?: string;
  className?: string;
  /** Added when it is a link. */
  linkClassName?: string;
  style?: CSSProperties;
  title?: string;
  onNavigate?: () => void;
  children?: ReactNode;
}) {
  const route = useHoldRoute(name, kind);
  if (!route) return <span className={className} style={style} title={title}>{children ?? name}</span>;
  return (
    <Link
      to={route}
      title={title ?? `Vis skema for ${name}`}
      style={style}
      className={[className, linkClassName ?? 'underline-offset-2 hover:underline'].filter(Boolean).join(' ')}
      onClick={(e) => {
        e.stopPropagation();
        onNavigate?.();
      }}
    >
      {children ?? name}
    </Link>
  );
}

/** "L1a1 MA, Alle 3. HTX-elever" as separate links. */
export function HoldLinks({ names, className }: { names: string[]; className?: string }) {
  return (
    <>
      {names.map((name, i) => (
        <span key={name + i}>
          {i > 0 && ', '}
          <HoldLink name={name} className={className} />
        </span>
      ))}
    </>
  );
}
