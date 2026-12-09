import { createHashRouter, RouterProvider } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { queryClient } from '@/lib/lectio/query';
import { Shell } from './Shell';
import { SchoolPicker } from './Onboarding';
import { SessionGate } from './SessionGate';
import { Loading, pageRoutes } from './routes';
import { rememberLaunch } from '@/lib/nav';

rememberLaunch(); // before the router touches the URL: decides whether the start page applies
const router = createHashRouter([{ element: <Shell />, children: pageRoutes }]);

function Root() {
  const { settings, ready } = useSettings();
  if (!ready) return null;
  if (!settings.school) return <SchoolPicker />;
  return (
    <SessionGate fallback={<Loading />}>
      <RouterProvider router={router} />
    </SessionGate>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SettingsProvider>
        <Root />
      </SettingsProvider>
    </QueryClientProvider>
  );
}
