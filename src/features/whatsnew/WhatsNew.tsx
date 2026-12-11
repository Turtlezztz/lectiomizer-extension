// The "Nyt i Lectiomizer" dialog, shown once after the extension updates (see ./model.ts).
import { useEffect, useState } from 'react';
import { Dialog } from 'radix-ui';
import { ExternalLink, Sparkles, X } from 'lucide-react';
import { useSettings } from '@/lib/settings';
import { extApi, getItem, isExtension, setItem } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { fetchNotes, PENDING_KEY, RELEASES_URL, type ReleaseNotes } from './model';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });

export function WhatsNew() {
  const { settings, ready } = useSettings();
  const [notes, setNotes] = useState<ReleaseNotes[] | null>(null);
  // Wait for the first-run tour; the two would sit on top of each other.
  const blocked = !ready || settings.tour === 'pending';

  useEffect(() => {
    if (!isExtension || blocked) return;
    let cancelled = false;
    (async () => {
      const since = await getItem<string | null>(PENDING_KEY, null);
      if (!since) return;
      const current: string = extApi.runtime.getManifest().version;
      try {
        const found = await fetchNotes(since, current);
        if (cancelled) return;
        if (found.length) setNotes(found);
        else await setItem(PENDING_KEY, null); // nothing to tell (or no notes yet): don't ask GitHub again
      } catch {
        // Offline or GitHub is down: try again next time the app opens.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [blocked]);

  const close = () => {
    setNotes(null);
    setItem(PENDING_KEY, null);
  };

  if (!notes) return null;
  const [latest] = notes;
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 animate-fade" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[min(640px,85vh)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop outline-none animate-pop mobile:top-[calc(var(--chrome-top)+var(--page-height)/2)] mobile:max-h-[min(640px,calc(var(--page-height)-1.5rem))]">
          <div className="flex items-start gap-3 border-b border-border px-5 py-4">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-fg">
              <Sparkles className="size-[18px]" />
            </div>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[16px] font-semibold tracking-[-0.01em]">Nyt i Lectiomizer</Dialog.Title>
              <Dialog.Description className="text-[13px] text-fg-muted">
                Du er opdateret til version {latest.version}
                {notes.length > 1 && ` – her er nyhederne fra de sidste ${notes.length} versioner`}.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Luk">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {notes.map((n) => (
              <section key={n.version}>
                <h3 className="mb-1.5 flex items-baseline gap-2 text-[13px] font-semibold">
                  Version {n.version}
                  {n.date && <span className="text-[12px] font-normal text-fg-subtle">{fmtDate(n.date)}</span>}
                </h3>
                <ul className="space-y-1.5">
                  {n.changes.map((c, i) => (
                    <li key={i} className="flex gap-2 text-[13.5px] leading-snug">
                      <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
            <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-fg-muted hover:text-fg">
              Alle versioner <ExternalLink className="size-3.5" />
            </a>
            <Button variant="primary" onClick={close}>
              Fedt!
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
