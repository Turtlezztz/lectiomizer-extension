// The grouped lists of the phone app's Mere and search pages: a heading, then rows in one rounded card.
import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export function ListGroup({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mb-5 break-inside-avoid', className)}>
      {label && <h2 className="px-1.5 pb-1.5 text-[11.5px] font-medium tracking-wide text-fg-subtle uppercase">{label}</h2>}
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-card">{children}</div>
    </section>
  );
}

/** A row: a link, a button or a label, whichever fits what it does. 48px tall so it is easy to hit; a narrow menu sets --row to tighten it. */
export const rowClass = 'flex min-h-[var(--row,48px)] w-full items-center gap-3 px-3.5 text-left text-[15px] text-fg transition-colors active:bg-surface-2';

export function RowContent({ icon: Icon, label, hint, trailing, active, chevron = true }: { icon?: LucideIcon; label: ReactNode; hint?: ReactNode; trailing?: ReactNode; active?: boolean; chevron?: boolean }) {
  return (
    <>
      {Icon && <Icon className={cn('size-[19px] shrink-0', active ? 'text-accent' : 'text-fg-subtle')} strokeWidth={active ? 2.2 : 1.9} />}
      <span className={cn('min-w-0 flex-1 truncate', active && 'font-medium')}>{label}</span>
      {hint && <span className="max-w-[45%] shrink-0 truncate text-[13px] text-fg-subtle">{hint}</span>}
      {trailing}
      {chevron && <ChevronRight className="size-4 shrink-0 text-fg-subtle/70" />}
    </>
  );
}
