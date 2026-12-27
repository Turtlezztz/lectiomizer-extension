import { ServerOff, WifiOff } from 'lucide-react';
import { useOutage } from '@/lib/lectio/query';
import { fmtTime, relativeDay } from '@/lib/format';
import { cn } from '@/lib/cn';

/** Shown while pages on screen are saved copies, or missing, because Lectio is down or can't be reached. */
export function OfflineBanner() {
  const outage = useOutage();
  if (!outage) return null;
  const { down, since } = outage;
  const at = since === null ? null : new Date(since);
  const Icon = down ? ServerOff : WifiOff;
  return (
    <div role="status" className={cn('border-b', down ? 'border-warning/25 bg-warning-soft text-warning-soft-fg' : 'border-border bg-surface-2 text-fg-muted')}>
      <div className="mx-auto flex max-w-[1400px] items-start gap-2 px-4 py-2 text-[13px] md:px-8">
        <Icon className="mt-[3px] size-3.5 shrink-0" />
        <p className="min-w-0 flex-1">
          <span className={cn('font-medium', !down && 'text-fg')}>
            {down ? 'Lectio er nede lige nu.' : 'Offline.'}
            {at && ` Data er fra ${relativeDay(at)} kl. ${fmtTime(at)}.`}
          </span>{' '}
          <span>{at ? 'Du kan ikke sende eller gemme noget, før Lectio svarer igen.' : 'Siden kommer frem, når Lectio svarer igen.'}</span>
        </p>
      </div>
    </div>
  );
}
