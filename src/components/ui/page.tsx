import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { usePageBar } from '@/app/page-bar';

// For pages without a PageHeader: usePageBar({ title }) puts their title in the phone app's top bar.
export { usePageBar, type BarAction, type PageBar } from '@/app/page-bar';

export function Page({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  // In the phone app the top bar sits right above, so the page starts closer to the edge.
  const padding = isMobile ? 'px-4 py-4 fold:px-6 fold:py-5' : 'px-4 py-6 sm:px-8 sm:py-8';
  return <div className={cn('mx-auto w-full animate-in', padding, wide ? 'max-w-[1400px]' : 'max-w-[1100px]', className)}>{children}</div>;
}

/**
 * A page's heading. In the phone app a plain-text title moves to the top bar (and is
 * left out here, so it isn't shown twice); the rest stays as a compact line under the bar.
 */
export function PageHeader({ title, description, actions, eyebrow, as = 'h1' }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; as?: 'h1' | 'h2' }) {
  const text = as === 'h1' && typeof title === 'string' ? title : undefined;
  usePageBar({ title: text });
  const inBar = isMobile && text != null;
  if (inBar && !description && !actions && !eyebrow) return null;
  const Heading = as;
  return (
    <header data-tour="header" className={cn('flex flex-wrap justify-between', inBar ? 'items-center' : 'items-end', isMobile ? 'mb-4 gap-3' : 'mb-6 gap-4')}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12.5px] font-medium text-fg-subtle">{eyebrow}</div>}
        {!inBar && <Heading className={cn('font-semibold tracking-[-0.025em] text-fg', isMobile ? 'text-[22px]' : 'text-[26px]', 'leading-tight')}>{title}</Heading>}
        {description && <p className={cn('text-[14px] text-fg-muted', !inBar && 'mt-1')}>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
