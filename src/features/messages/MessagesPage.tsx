// Beskeder: a three-pane mail app on wide screens (folders | threads | the open
// thread or a new message); on small screens the list and the thread are
// separate steps. /messages/:id opens a thread, /messages/new writes one.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { CheckCircle2, MessagesSquare, SquarePen, X } from 'lucide-react';
import { usePageAction } from '@/app/command-actions';
import { useSchoolId } from '@/lib/lectio/query';
import { pageUrl } from '@/lib/lectio/paths';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { fillHeight, keyboardStyle, useKeyboardInset } from '@/components/use-keyboard-inset';
import { useMessageList } from './data';
import { NEW_ID, composePath, listPath, threadPath } from './model';
import { FolderRail, MessageList } from './MessageList';
import { ThreadPane } from './ThreadPane';
import { ComposePane } from './ComposePane';
import { DraftList } from './DraftList';
import { DRAFTS_FOLDER } from './local';
import type { Folder } from './types';

const DRAFTS_ENTRY: Folder = {
  id: DRAFTS_FOLDER,
  depth: 0,
  label: 'Kladder',
  title: `Beskeder, du ikke har sendt endnu (gemt ${isMobile ? 'på denne telefon' : 'i denne browser'})`,
  source: null,
  toggle: null,
  open: false,
  current: false,
};

export default function MessagesPage() {
  const { id = null } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const school = useSchoolId();
  const folder = params.get('mappe');
  const to = params.get('til');
  const kladde = params.get('kladde');
  const inDrafts = folder === DRAFTS_FOLDER;
  const lectioFolder = inDrafts ? null : folder;
  const list = useMessageList(lectioFolder);
  const listUrl = pageUrl(school, listPath(lectioFolder));
  const data = list.data?.data;

  // Threads opened in this session show as read until Lectio's list is fetched again.
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (id && id !== NEW_ID) setReadIds((s) => (s.has(id) ? s : new Set(s).add(id)));
  }, [id]);

  const { sent, draftSaved } = (location.state as { sent?: boolean; draftSaved?: boolean } | null) ?? {};
  const keep = folder ? `?mappe=${encodeURIComponent(folder)}` : '';
  const goList = (state?: object) => navigate(`/messages${keep}`, { state });
  const open = (threadId: string) => navigate(`/messages/${encodeURIComponent(threadId)}${keep}`);
  const compose = (recipient?: string) =>
    navigate(`/messages/${NEW_ID}${recipient ? `?til=${encodeURIComponent(recipient)}${folder ? `&mappe=${encodeURIComponent(folder)}` : ''}` : keep}`);
  const openDraft = (draftId: string) => navigate(`/messages/${NEW_ID}?kladde=${encodeURIComponent(draftId)}&mappe=${DRAFTS_FOLDER}`);
  const selectFolder = (next: string) => {
    const p = new URLSearchParams(params);
    p.set('mappe', next);
    p.delete('til');
    p.delete('kladde');
    setParams(p);
    if (id) navigate(`/messages?${p}`);
  };

  const lectioFolders = data?.folders || [];
  const folders = lectioFolders.length ? [...lectioFolders, DRAFTS_ENTRY] : lectioFolders;
  const current = folder ?? folders.find((f) => f.current)?.id ?? folders.find((f) => f.label === data?.folder)?.id ?? null;
  const folderLabel = inDrafts
    ? DRAFTS_ENTRY.label
    : (folder && folders.find((f) => f.id === folder)?.label) || data?.folder || folders.find((f) => f.id === current)?.label || 'Beskeder';
  const detail = !!id;
  const composing = id === NEW_ID;
  const keyboard = useKeyboardInset();
  usePageAction('Ny besked', composing ? undefined : () => compose());
  usePageAction('Tilbage til beskeder', detail ? () => goList() : undefined);

  const notice =
    sent || draftSaved ? (
      <p role="status" className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success-soft-fg animate-in">
        <CheckCircle2 className="size-4 shrink-0" />
        <span className="flex-1">{sent ? 'Beskeden er sendt.' : 'Kladden er gemt. Du finder den her under Kladder.'}</span>
        <button
          type="button"
          aria-label="Luk"
          className="mobile:-m-2 mobile:p-2.5"
          onClick={() =>
            navigate(location.pathname + location.search, {
              replace: true,
              state: null,
            })
          }
        >
          <X className="size-3.5" />
        </button>
      </p>
    ) : undefined;

  return (
    // List and thread side by side from lg up, and on a foldable's inner screen (`mobile:fold:`);
    // on a phone they are separate steps. Both are CSS only, so folding keeps the open thread.
    <div className={cn('flex h-[calc(100dvh-3.5rem)] min-h-0 overflow-hidden md:h-dvh', fillHeight)} style={keyboardStyle(keyboard)}>
      <FolderRail className="hidden xl:flex" folders={folders} current={current} onSelect={selectFolder} onCompose={() => compose()} />
      <section
        aria-label="Tråde"
        className={cn(
          'min-h-0 min-w-0 flex-col border-border bg-bg lg:w-[340px] lg:shrink-0 lg:border-r xl:w-[360px] mobile:fold:w-[272px] mobile:fold:shrink-0 mobile:fold:border-r',
          detail ? 'hidden lg:flex mobile:fold:flex' : 'flex flex-1 lg:flex-none mobile:fold:flex-none',
        )}
      >
        {inDrafts ? (
          <DraftList
            folders={folders}
            activeId={composing ? kladde : null}
            notice={notice}
            onOpen={openDraft}
            onFolder={selectFolder}
            onCompose={() => compose()}
          />
        ) : (
          <MessageList
            query={list}
            folders={folders}
            currentFolder={current}
            folderLabel={folderLabel}
            activeId={composing ? null : id}
            readIds={readIds}
            notice={notice}
            onOpen={open}
            onFolder={selectFolder}
            onCompose={() => compose()}
            lectioHref={listUrl}
          />
        )}
      </section>
      <section aria-label={composing ? 'Ny besked' : 'Tråd'} className={cn('min-h-0 min-w-0 flex-1 flex-col bg-bg', detail ? 'flex' : 'hidden lg:flex mobile:fold:flex')}>
        {composing ? (
          <ComposePane
            key={`${to || ''}|${kladde || ''}`}
            to={to}
            draft={kladde}
            listUrl={listUrl}
            lectioHref={pageUrl(school, composePath(to))}
            onBack={() => goList()}
            onSent={() => goList({ sent: true })}
            onDraftSaved={() =>
              navigate(`/messages?mappe=${DRAFTS_FOLDER}`, {
                state: { draftSaved: true },
              })
            }
          />
        ) : id ? (
          <ThreadPane
            key={id}
            id={id}
            listUrl={listUrl}
            lectioHref={pageUrl(school, threadPath(id))}
            onBack={() => goList()}
            onDeleted={() => {
              list.refetch();
              goList();
            }}
            onWrite={(recipient) => compose(recipient)}
          />
        ) : (
          <EmptyState
            className="flex-1"
            icon={<MessagesSquare />}
            title={inDrafts ? 'Vælg en kladde' : 'Vælg en tråd'}
            description={inDrafts ? 'Vælg en kladde i listen for at skrive videre på den.' : 'Vælg en besked i listen for at læse den, eller skriv en ny.'}
            action={
              <Button size="sm" onClick={() => compose()}>
                <SquarePen /> Ny besked
              </Button>
            }
          />
        )}
      </section>
    </div>
  );
}
