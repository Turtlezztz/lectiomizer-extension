// Kladder: new messages the student saved (or left half-written) without
// sending. They live only in this browser's storage; nothing is sent to Lectio.
import type { ReactNode } from 'react';
import { FilePen, SquarePen, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/states';
import { fmtTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { dayLabel } from './model';
import { DRAFTS, composeDrafts, isSavedDraftId, putDraft, type Draft, type Drafts } from './local';
import { useStudentStore } from './store';
import { FolderMenu } from './MessageList';
import type { Folder } from './types';

const when = (at: number) => {
  const d = new Date(at);
  const day = dayLabel(d);
  return day === 'I dag' ? fmtTime(d) : day;
};

function Row({ id, draft, active, onOpen, onDelete }: { id: string; draft: Draft; active: boolean; onOpen: () => void; onDelete: () => void }) {
  const to = draft.to?.filter(Boolean).join(', ');
  const preview = draft.body.replace(/\s+/g, ' ').trim();
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 pr-10 text-left transition-colors',
          active ? 'bg-accent-soft/70 ring-1 ring-accent/20' : 'hover:bg-surface-2',
        )}
      >
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-subtle ring-1 ring-border">
          <FilePen className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-fg">{to ? `Til ${to}` : 'Ingen modtagere'}</span>
            <span className="shrink-0 text-[12px] text-fg-subtle tabular-nums">{when(draft.at)}</span>
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-fg-muted">{draft.subject?.trim() || '(intet emne)'}</span>
          {preview && <span className="mt-0.5 block truncate text-[12px] text-fg-subtle">{preview}</span>}
          {!isSavedDraftId(id) && <span className="mt-0.5 block text-[11.5px] text-fg-subtle">Ikke gemt endnu · slettes efter 30 dage</span>}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Slet kladden ${draft.subject?.trim() || ''}`.trim()}
        title="Slet kladden"
        onClick={onDelete}
        className="absolute top-2 right-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-lg:opacity-100 mobile:absolute mobile:opacity-100"
      >
        <Trash2 />
      </Button>
    </li>
  );
}

export function DraftList({
  folders,
  activeId,
  notice,
  onOpen,
  onFolder,
  onCompose,
}: {
  folders: Folder[];
  activeId: string | null;
  notice?: ReactNode;
  onOpen: (id: string) => void;
  onFolder: (id: string) => void;
  onCompose: () => void;
}) {
  const store = useStudentStore<Drafts>(DRAFTS, {});
  const list = composeDrafts(store.value);
  const remove = (id: string) => store.update((all) => putDraft(all, id, null));
  const label = 'Kladder';

  return (
    <>
      <header className="flex flex-col gap-3 border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="xl:hidden">
              <FolderMenu folders={folders} current={folders.find((f) => f.label === label)?.id ?? null} label={label} onSelect={onFolder} />
            </div>
            <h1 className="hidden truncate text-[19px] font-semibold tracking-[-0.02em] text-fg xl:block">{label}</h1>
            <p className="text-[12.5px] text-fg-subtle tabular-nums">
              {!store.ready ? 'Henter …' : list.length === 1 ? '1 kladde' : `${list.length} kladder`} · {isMobile ? 'kun på denne telefon' : 'kun i denne browser'}
            </p>
          </div>
          <Button variant="primary" size="sm" className="xl:hidden" onClick={onCompose} aria-label="Ny besked">
            <SquarePen /> <span className="max-sm:hidden mobile:hidden mobile:md:inline">Ny besked</span>
          </Button>
        </div>
        {notice}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!store.ready ? (
          <div className="space-y-2 p-4" aria-busy="true" aria-label="Indlæser kladder">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : !list.length ? (
          <EmptyState
            icon={<FilePen />}
            title="Ingen kladder"
            description="Tryk på „Gem kladde“, når du skriver en besked, for at gemme den her og sende den senere."
          />
        ) : (
          <ul className="space-y-0.5 p-2" aria-label="Kladder">
            {list.map(({ id, draft }) => (
              <Row key={id} id={id} draft={draft} active={id === activeId} onOpen={() => onOpen(id)} onDelete={() => remove(id)} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
