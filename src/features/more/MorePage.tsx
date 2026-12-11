import { lazy, Suspense } from 'react';
import { Page } from '@/components/ui/page';
import { Loading } from '@/app/routes';
import { useShell } from '@/app/mobile/shell-context';
import { MoreMenu } from './MoreMenu';

const HomePage = lazy(() => import('@/features/home/HomePage'));

/** The Mere tab's first page: the menu. */
export default function MorePage() {
  const { split } = useShell();
  // Unfolded, the shell shows the menu beside the page; Overblik fills the page until something is picked.
  if (split)
    return (
      <Suspense fallback={<Loading />}>
        <HomePage />
      </Suspense>
    );
  return (
    <Page className="max-w-[720px]">
      <MoreMenu />
    </Page>
  );
}
