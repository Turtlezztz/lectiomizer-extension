import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSettings } from '@/lib/settings';
import { queryClient, readElevId } from '@/lib/lectio/query';
import { NotLoggedInError, getPage } from '@/lib/lectio/client';
import { pageUrl, PATHS } from '@/lib/lectio/paths';
import { LoginGate } from './Onboarding';

const Locked = createContext(false);
/** True while the login prompt lies on top of the app (the phone shell hides its bars meanwhile). */
export const useSessionLocked = () => useContext(Locked);

/**
 * Checks the Lectio session once, then keeps an eye on every page load and
 * action: when one of them lands on Lectio's login page, the session is checked
 * again and, if it really has expired, the login prompt is shown (rather than
 * leaving each page with its own error). Once the app has been shown, the prompt
 * lies on top of it instead of replacing it, so text the student hasn't saved
 * yet (feedback, questionnaires, profile) is still there after logging in again.
 * Then the failed pages are reloaded – or everything, if someone else logged in.
 * `children` is the app (the router); `fallback` shows during the first check.
 */
export function SessionGate({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const { settings } = useSettings();
  const school = settings.school!;
  const session = useQuery({
    queryKey: ['session', school.id],
    // The signed-in student's elevid ('' for anyone else), so a login as someone else can be told apart.
    queryFn: async () => readElevId(await getPage(pageUrl(school.id, PATHS.home))) ?? '',
    retry: false,
    staleTime: 5 * 60_000,
  });
  const loggedOut = session.error instanceof NotLoggedInError;

  useEffect(() => {
    const recheck = () => queryClient.refetchQueries({ queryKey: ['session', school.id], exact: true }, { cancelRefetch: false });
    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'error' || event.query.queryKey[0] === 'session') return;
      if (event.action.error instanceof NotLoggedInError) recheck();
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error' && event.action.error instanceof NotLoggedInError) recheck();
    });
    return () => {
      offQueries();
      offMutations();
    };
  }, [school.id]);

  // The login happens in another tab; check again whenever the student comes back here.
  useEffect(() => {
    if (!loggedOut) return;
    const recheck = () => {
      if (document.visibilityState === 'visible') session.refetch({ cancelRefetch: false });
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [loggedOut, session.refetch]);

  // Logged out → back in: reload what failed under the old session. Pages that loaded fine
  // keep their data (and the forms built on them). A different student – also one who logged
  // in on lectio.dk while this tab stayed open – starts over, so nothing of the last one's shows.
  const shown = useRef(false);
  const owner = useRef<string | undefined>(undefined);
  const wasLoggedOut = useRef(false);
  useEffect(() => {
    if (loggedOut) wasLoggedOut.current = true;
    if (loggedOut || !session.isSuccess) return;
    // Only an id actually read counts: a page without one (an outage page) mustn't reset the forms.
    const before = owner.current;
    if (session.data) owner.current = session.data;
    const others = (q: { queryKey: readonly unknown[] }) => q.queryKey[0] !== 'session';
    if (before && session.data && before !== session.data) queryClient.resetQueries({ predicate: others });
    else if (wasLoggedOut.current) queryClient.invalidateQueries({ predicate: (q) => others(q) && q.state.status === 'error' });
    wasLoggedOut.current = false;
  }, [loggedOut, session.isSuccess, session.data]);

  if (session.isPending) return fallback;
  const gate = loggedOut && <LoginGate school={school} checking={session.isFetching} onCheck={() => session.refetch()} overlay={shown.current} />;
  if (gate && !shown.current) return gate;
  shown.current = true;
  return (
    <>
      <div className="contents" inert={!!gate} aria-hidden={!!gate || undefined}>
        <Locked value={!!gate}>{children}</Locked>
      </div>
      {gate}
    </>
  );
}
