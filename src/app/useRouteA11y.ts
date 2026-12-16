import { useEffect, useRef, useState, type RefObject } from 'react';
import { useLocation } from 'react-router';
import { routeTitle } from './mobile/tabs';

/**
 * Keeps document.title in sync with the active route, announces genuine page
 * transitions politely for screen readers, and moves focus into `<main>` when
 * focus was left outside it (such as in the sidebar).
 */
export function useRouteA11y(mainRef?: RefObject<HTMLElement | null>, customTitle?: string) {
  const { pathname } = useLocation();
  const title = customTitle || routeTitle(pathname);
  const titleRef = useRef(title);
  titleRef.current = title;
  const [announcement, setAnnouncement] = useState('');
  const prevPath = useRef<string | null>(null);

  useEffect(() => {
    document.title = title === 'Lectiomizer' ? 'Lectiomizer' : `${title} · Lectiomizer`;
  }, [title]);

  useEffect(() => {
    const previous = prevPath.current;
    prevPath.current = pathname;
    if (previous === null || previous === pathname) return;
    // Clear first so consecutive routes sharing a title (e.g. /messages -> /messages/123) still announce.
    setAnnouncement('');
    const id = requestAnimationFrame(() => {
      setAnnouncement(titleRef.current);
      const main = mainRef?.current;
      if (!main) return;
      const active = document.activeElement;
      // Preserve intentional autofocus inside the new page (e.g. search or compose fields) and open dialogs.
      if (active && (main.contains(active) || active.closest('[role="dialog"]'))) return;
      main.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [pathname, mainRef]);

  return announcement;
}
