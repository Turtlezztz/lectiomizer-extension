// The "Bedøm Lectiomizer" dialog (see ./model.ts).
import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { Star, X } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import { extApi, getItem, isExtension, setItem } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { PENDING_KEY as WHATS_NEW_KEY } from '@/features/whatsnew/model';
import { ANSWER_KEY, CHROME_STORE_ID, INSTALLED_KEY, REVIEW_URL, shouldAsk, SNOOZE, type Answer } from './model';

export function RatePrompt() {
  const { settings, ready } = useSettings();
  const [open, setOpen] = useState(false);
  // Never on top of the first-run tour.
  const blocked = !ready || settings.tour === 'pending';

  useEffect(() => {
    if (!isExtension || blocked || extApi.runtime.id !== CHROME_STORE_ID) return;
    let cancelled = false;
    (async () => {
      // "Nyt i Lectiomizer" has this session; ask another time.
      if (await getItem<string | null>(WHATS_NEW_KEY, null)) return;
      let installedAt = await getItem<number | null>(INSTALLED_KEY, null);
      if (installedAt == null) {
        // Installed before the background recorded it: start the clock now.
        installedAt = Date.now();
        await setItem(INSTALLED_KEY, installedAt);
      }
      const answer = await getItem<Answer>(ANSWER_KEY, null);
      if (!cancelled && shouldAsk(installedAt, answer, Date.now())) setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [blocked]);

  const answer = (value: Answer) => {
    setOpen(false);
    setItem(ANSWER_KEY, value);
  };
  const later = () => answer(Date.now() + SNOOZE);

  if (!open) return null;
  return (
    <Dialog.Root open onOpenChange={(o) => !o && later()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 animate-fade" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 mobile:top-[calc(var(--chrome-top)+var(--page-height)/2)] rounded-2xl border border-border bg-surface shadow-pop outline-none animate-pop">
          <div className="flex items-start gap-3 px-5 pt-5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-fg">
              <Star className="size-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[16px] font-semibold tracking-[-0.01em]">Bedøm Lectiomizer</Dialog.Title>
              <Dialog.Description className="mt-1 text-[13.5px] leading-snug text-fg-muted">
                Du har brugt Lectiomizer i et par dage nu. Vil du skrive en kort anmeldelse i Chrome Web Store? Det hjælper andre elever med at finde den.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Luk">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 px-5 pt-4 pb-5">
            <Button variant="ghost" onClick={() => answer('done')}>
              Nej tak
            </Button>
            <Button onClick={later}>Måske senere</Button>
            <Button variant="primary" asChild>
              <a href={REVIEW_URL} target="_blank" rel="noreferrer" onClick={() => answer('done')}>
                Bedøm
              </a>
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
