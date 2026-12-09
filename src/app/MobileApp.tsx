// The phone app's root (iOS + Android): the same pages, providers and session
// handling as the extension's App.tsx, inside MobileShell – tabs at the bottom
// instead of a sidebar – and with the pages only the phone has (Mere, search,
// notifications). Left out on purpose: the sidebar tour, the rate prompt,
// "Nyt i Lectiomizer" (the extension's changelog) and the keyboard shortcuts.
import { lazy } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { SettingsProvider, useSettings, type Settings } from '@/lib/settings';
import { queryClient } from '@/lib/lectio/query';
import { forgetLaunch, openedWithoutRoute, rememberLaunch } from '@/lib/nav';
import { SchoolPicker } from './Onboarding';
import { SessionGate } from './SessionGate';
import { lazyRoute, Loading, pageRoutes } from './routes';
import { MobileShell } from './mobile/MobileShell';
import { attachNav } from './mobile/nav-store';
import { startRoute } from './mobile/tabs';

rememberLaunch(); // before anything touches the URL: was the app opened plainly, or on a page (a notification, a reload)?

let router: ReturnType<typeof createHashRouter> | undefined;
/** Created once the settings are read, because they decide the page a plain launch opens on. */
function appRouter(startPage: Settings['startPage']) {
  if (router) return router;
  if (openedWithoutRoute()) window.history.replaceState(window.history.state, '', `#${startRoute(startPage)}`);
  forgetLaunch(); // the start page is settled here; Overblik must not redirect on its own
  router = createHashRouter([
    {
      element: <MobileShell />,
      children: [
        ...pageRoutes,
        { path: 'more', element: lazyRoute(lazy(() => import('@/features/more/MorePage'))) },
        { path: 'search', element: lazyRoute(lazy(() => import('@/features/more/SearchPage'))) },
        { path: 'notifications', element: lazyRoute(lazy(() => import('@/features/more/NotificationsPage'))) },
      ],
    },
  ]);
  attachNav(router);
  return router;
}

function Root() {
  const { settings, ready } = useSettings();
  if (!ready) return null;
  if (!settings.school) return <SchoolPicker />;
  return (
    <SessionGate
      fallback={
        <div className="pt-[var(--chrome-top)]">
          <Loading />
        </div>
      }
    >
      <RouterProvider router={appRouter(settings.startPage)} />
    </SessionGate>
  );
}

export function MobileApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <Root />
      </SettingsProvider>
    </QueryClientProvider>
  );
}
