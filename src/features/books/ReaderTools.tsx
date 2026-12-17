// The reader's tools: the side panel (contents, search, assignments, notes),
// the toolbar for a selection or a highlight, reading settings, and the
// read-aloud controls.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ALargeSmall, Check, Highlighter, Loader2, Minus, NotebookPen, Pause, Play, Plus, Search, SkipBack, SkipForward, Square, StickyNote, Trash2, Volume2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { BookInfo } from '@/lib/ibog/client';
import { HIGHLIGHT_COLORS, colorHex, type Highlight, type SearchHit } from '@/lib/ibog/services';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { DEFAULT_SETTINGS, useAssignments, useBookSearch, type ReaderSettings } from './ibog';
import { isDanish, type SpeechState } from './speech';

export type PanelTab = 'toc' | 'search' | 'assignments' | 'notes';
type Go = (pageId: number, cid?: number | null) => void;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ---------------------------------------------------------------- side panel

export function SidePanel({
  book,
  tab,
  onTab,
  toc,
  query,
  onQuery,
  current,
  go,
  highlights,
  highlightsState,
  pageOrder,
  onDelete,
}: {
  book: BookInfo | undefined;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  toc: React.ReactNode;
  query: string;
  onQuery: (q: string) => void;
  current: number | null;
  go: Go;
  highlights: Highlight[];
  highlightsState: { isPending: boolean; error: unknown };
  pageOrder: Map<number, number>;
  onDelete: (h: Highlight) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pt-3">
        <Segmented
          aria-label="Sidepanel"
          className="flex w-full [&>button]:flex-1 [&>button]:justify-center [&>button]:px-1.5"
          value={tab}
          onChange={onTab}
          options={[
            { value: 'toc', label: 'Indhold' },
            { value: 'search', label: 'Søg' },
            { value: 'assignments', label: 'Opgaver' },
            { value: 'notes', label: 'Noter', count: highlights.length || undefined },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {tab === 'toc' && toc}
        {tab === 'search' && <SearchPanel book={book} query={query} onQuery={onQuery} current={current} go={go} />}
        {tab === 'assignments' && <AssignmentsPanel book={book} current={current} go={go} />}
        {tab === 'notes' && <NotesPanel highlights={highlights} state={highlightsState} current={current} go={go} pageOrder={pageOrder} onDelete={onDelete} />}
      </div>
    </div>
  );
}

function PanelMessage({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-6 text-center text-[13px] leading-relaxed text-fg-muted">{children}</p>;
}

function ListSkeleton() {
  return (
    <div className="space-y-3 px-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Ukendt fejl');

function HitButton({ hit, active, onClick, children }: { hit: SearchHit; active: boolean; onClick: () => void; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('ib-hit block w-full rounded-lg px-2.5 py-2 text-left transition-colors', active ? 'bg-accent-soft/70' : 'hover:bg-surface-3')}
    >
      <div className="text-[13.5px] leading-snug font-medium text-fg" dangerouslySetInnerHTML={{ __html: hit.titleHtml }} />
      {children}
      {hit.snippets.slice(0, 1).map((s, i) => (
        <div key={i} className="mt-0.5 line-clamp-3 text-[12.5px] leading-snug text-fg-muted" dangerouslySetInnerHTML={{ __html: s }} />
      ))}
    </button>
  );
}

function SearchPanel({ book, query, onQuery, current, go }: { book: BookInfo | undefined; query: string; onQuery: (q: string) => void; current: number | null; go: Go }) {
  const debounced = useDebounced(query, 350);
  const search = useBookSearch(book, debounced);
  const q = debounced.trim();
  const data = search.data;
  return (
    <div>
      <div className="relative px-1 pb-3">
        <Search className="pointer-events-none absolute top-[18px] left-4 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Søg i bogen …" aria-label="Søg i bogen" className="pl-9" autoFocus />
      </div>
      {q.length < 2 ? (
        <PanelMessage>Søg efter ord eller emner i hele bogen. Søgningen forstår også ord, der betyder det samme.</PanelMessage>
      ) : search.error ? (
        <PanelMessage>Kunne ikke søge: {errorText(search.error)}</PanelMessage>
      ) : !data ? (
        <ListSkeleton />
      ) : (
        <div className={cn(search.isPlaceholderData && 'opacity-60')}>
          {data.didYouMean && (
            <p className="px-2 pb-2 text-[13px] text-fg-muted">
              Mente du{' '}
              <button type="button" className="font-medium text-accent-soft-fg underline" onClick={() => onQuery(data.didYouMean)}>
                {data.didYouMean}
              </button>
              ?
            </p>
          )}
          <p className="px-2 pb-1.5 text-[12px] text-fg-subtle">{data.total ? `${data.total} resultater${data.total > data.hits.length ? ` – de ${data.hits.length} bedste` : ''}` : 'Ingen resultater'}</p>
          <ul className="space-y-0.5">
            {data.hits.map((h) => (
              <li key={`${h.pageId}-${h.cid}`}>
                <HitButton hit={h} active={h.pageId === current} onClick={() => go(h.pageId, h.cid)}>
                  <div className="truncate text-[11.5px] text-fg-subtle">{h.crumbs.map((c) => c.title).join(' › ')}</div>
                </HitButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AssignmentsPanel({ book, current, go }: { book: BookInfo | undefined; current: number | null; go: Go }) {
  const all = useAssignments(book, true);
  const [filter, setFilter] = useState('');
  const groups = useMemo(() => {
    const f = filter.trim().toLocaleLowerCase('da');
    const out: { chapter: string; items: SearchHit[] }[] = [];
    for (const h of all.data || []) {
      if (f && !`${h.titleHtml} ${h.pageTitle} ${h.snippets.join(' ')}`.replace(/<[^>]+>/g, '').toLocaleLowerCase('da').includes(f)) continue;
      const chapter = h.crumbs[0]?.title || 'Øvrige';
      if (out[out.length - 1]?.chapter !== chapter) out.push({ chapter, items: [] });
      out[out.length - 1].items.push(h);
    }
    return out;
  }, [all.data, filter]);

  if (all.error) return <PanelMessage>Kunne ikke hente opgaverne: {errorText(all.error)}</PanelMessage>;
  if (!all.data) return <ListSkeleton />;
  if (!all.data.length) return <PanelMessage>Bogen har ingen opgaver, Lectiomizer kan finde.</PanelMessage>;
  const count = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <div>
      <div className="px-1 pb-2">
        <Input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Filtrér ${all.data.length} opgaver …`} aria-label="Filtrér opgaver" />
      </div>
      {!count && <PanelMessage>Ingen opgaver passer.</PanelMessage>}
      {groups.map((g, i) => (
        <section key={`${g.chapter}-${i}`} className="mb-2">
          <h3 className="sticky -top-3 z-10 bg-surface/95 px-2 py-1.5 text-[12px] font-semibold tracking-[0.02em] text-fg-muted backdrop-blur">
            {g.chapter} <span className="font-normal text-fg-subtle tabular-nums">{g.items.length}</span>
          </h3>
          <ul className="space-y-0.5">
            {g.items.map((h) => (
              <li key={`${h.pageId}-${h.cid}`}>
                <HitButton hit={h} active={h.pageId === current} onClick={() => go(h.pageId, h.cid)}>
                  {h.pageTitle && <div className="truncate text-[11.5px] text-fg-subtle">{h.pageTitle}</div>}
                </HitButton>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function NotesPanel({
  highlights,
  state,
  current,
  go,
  pageOrder,
  onDelete,
}: {
  highlights: Highlight[];
  state: { isPending: boolean; error: unknown };
  current: number | null;
  go: Go;
  pageOrder: Map<number, number>;
  onDelete: (h: Highlight) => void;
}) {
  const [onlyNotes, setOnlyNotes] = useState(false);
  const pages = useMemo(() => {
    const list = highlights.filter((h) => !onlyNotes || h.note).sort((a, b) => (pageOrder.get(a.pageId) ?? 1e9) - (pageOrder.get(b.pageId) ?? 1e9) || a.pageId - b.pageId || a.createdAt - b.createdAt);
    const out: { pageId: number; title: string; items: Highlight[] }[] = [];
    for (const h of list) {
      if (out[out.length - 1]?.pageId !== h.pageId) out.push({ pageId: h.pageId, title: h.pageTitle, items: [] });
      out[out.length - 1].items.push(h);
    }
    return out;
  }, [highlights, onlyNotes, pageOrder]);

  if (state.isPending) return <ListSkeleton />;
  if (state.error) return <PanelMessage>Kunne ikke hente dine noter: {errorText(state.error)}</PanelMessage>;
  if (!highlights.length)
    return (
      <PanelMessage>
        <Highlighter className="mx-auto mb-2 size-5 text-fg-subtle" />
        Markér noget tekst i bogen for at farve den eller skrive en note. Dine markeringer gemmes på ibog, så du også ser dem dér.
      </PanelMessage>
    );
  return (
    <div>
      <div className="flex px-1 pb-2">
        <Segmented
          aria-label="Filtrér markeringer"
          value={onlyNotes ? 'notes' : 'all'}
          onChange={(v) => setOnlyNotes(v === 'notes')}
          options={[
            { value: 'all', label: 'Alle', count: highlights.length },
            { value: 'notes', label: 'Med note', count: highlights.filter((h) => h.note).length },
          ]}
        />
      </div>
      {pages.map((p) => (
        <section key={p.pageId} className="mb-3">
          <button type="button" onClick={() => go(p.pageId)} className={cn('w-full truncate px-2 py-1 text-left text-[12px] font-semibold tracking-[0.02em] hover:text-fg', p.pageId === current ? 'text-accent-soft-fg' : 'text-fg-muted')}>
            {p.title || `Side ${p.pageId}`}
          </button>
          <ul className="space-y-1">
            {p.items.map((h) => (
              <li key={h.key} className="group relative">
                <button type="button" onClick={() => go(h.pageId, h.cid)} className="block w-full rounded-lg py-1.5 pr-8 pl-3 text-left transition-colors hover:bg-surface-3">
                  <span className="absolute inset-y-2 left-1 w-1 rounded-full" style={{ background: colorHex(h.color) }} />
                  <span className="line-clamp-3 text-[13px] leading-snug text-fg">{h.quote}</span>
                  {h.note && (
                    <span className="mt-1 flex gap-1.5 text-[12.5px] leading-snug text-fg-muted">
                      <StickyNote className="mt-0.5 size-3.5 shrink-0" />
                      <span className="line-clamp-4 whitespace-pre-line">{h.note}</span>
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Slet markeringen"
                  onClick={() => onDelete(h)}
                  className="absolute top-1.5 right-1 flex size-6 items-center justify-center rounded text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 mobile:opacity-100 hover:bg-surface hover:text-danger focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- selection and highlight toolbar

export type Pop = { x: number; y: number } & ({ kind: 'new'; quote: string; anchor: Node | null } | { kind: 'edit'; highlight: Highlight; anchor: Node | null });

export function HighlightPopover({
  pop,
  onClose,
  onAdd,
  onUpdate,
  onDelete,
  onRead,
  canRead,
  saving,
  error,
}: {
  pop: Pop;
  onClose: () => void;
  onAdd: (color: string, note: string) => void;
  onUpdate: (h: Highlight) => void;
  onDelete: (h: Highlight) => void;
  onRead: (from: Node | null) => void;
  canRead: boolean;
  saving: boolean;
  error: unknown;
}) {
  const existing = pop.kind === 'edit' ? pop.highlight : null;
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState(existing?.note ?? '');
  const [color, setColor] = useState(existing?.color ?? 'hl-yellow');

  const save = () => {
    if (existing) onUpdate({ ...existing, note, color });
    else onAdd(color, note);
  };

  return (
    <div
      role="dialog"
      aria-label={existing ? 'Markering' : 'Markér tekst'}
      onMouseDown={(e) => {
        // Keep the selection while choosing.
        if (!(e.target as HTMLElement).closest('textarea')) e.preventDefault();
      }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className={cn('absolute z-40 -translate-x-1/2 rounded-xl border border-border bg-surface p-1.5 shadow-pop animate-in', writing ? 'w-[300px]' : 'w-max')}
      style={{ left: pop.x, top: pop.y }}
    >
      {writing ? (
        <div className="space-y-2 p-1">
          <div className="line-clamp-2 border-l-2 pl-2 text-[12.5px] text-fg-muted" style={{ borderColor: colorHex(color) }}>
            {existing?.quote ?? (pop.kind === 'new' ? pop.quote : '')}
          </div>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Skriv en note …"
            aria-label="Note"
            autoFocus
            className="min-h-20 text-[13.5px]"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save();
            }}
          />
          <div className="flex items-center gap-1">
            <Colors value={color} onPick={setColor} />
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => (existing ? setWriting(false) : onClose())}>
                Annullér
              </Button>
              <Button size="sm" variant="primary" onClick={save} disabled={saving}>
                {saving ? <Loader2 className="animate-spin" /> : <Check />} Gem
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-0.5">
          <Colors
            value={existing?.color ?? null}
            onPick={(c) => {
              setColor(c);
              if (existing) onUpdate({ ...existing, color: c });
              else onAdd(c, '');
            }}
          />
          <span className="mx-1 h-5 w-px bg-border" />
          <ToolButton label={existing?.note ? 'Redigér note' : 'Note'} onClick={() => setWriting(true)}>
            <NotebookPen />
          </ToolButton>
          {canRead && (
            <ToolButton label="Læs op herfra" onClick={() => onRead(pop.anchor)}>
              <Volume2 />
            </ToolButton>
          )}
          {existing && (
            <ToolButton label="Slet markeringen" onClick={() => onDelete(existing)} danger>
              <Trash2 />
            </ToolButton>
          )}
          {saving && <Loader2 className="mx-1 size-4 animate-spin text-fg-subtle" />}
        </div>
      )}
      {existing?.note && !writing && <p className="max-w-[280px] px-2 pt-1 pb-1 text-[13px] leading-snug whitespace-pre-line text-fg">{existing.note}</p>}
      {!!error && <p className="px-2 pt-1 text-[12px] text-danger">Kunne ikke gemme: {errorText(error)}</p>}
    </div>
  );
}

function Colors({ value, onPick }: { value: string | null; onPick: (c: string) => void }) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Farve">
      {HIGHLIGHT_COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          title={c.name}
          aria-label={c.name}
          aria-pressed={value === c.id}
          onClick={() => onPick(c.id)}
          className="flex size-7 items-center justify-center rounded-md hover:bg-surface-3"
        >
          <span className={cn('size-4 rounded-full ring-1 ring-black/10', value === c.id && 'ring-2 ring-fg ring-offset-1 ring-offset-surface')} style={{ background: c.hex }} />
        </button>
      ))}
    </div>
  );
}

function ToolButton({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn('flex h-7 items-center gap-1 rounded-md px-1.5 text-[12.5px] font-medium text-fg-muted hover:bg-surface-3 hover:text-fg [&_svg]:size-4', danger && 'hover:text-danger')}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- reading settings

const FONT_OPTIONS: { value: ReaderSettings['font']; label: string }[] = [
  { value: 'sans', label: 'Standard' },
  { value: 'serif', label: 'Serif' },
  { value: 'readable', label: 'Letlæst' },
];

export function SettingsMenu({
  settings,
  change,
  voices,
  speech,
  onRead,
}: {
  settings: ReaderSettings;
  change: (p: Partial<ReaderSettings>) => void;
  voices: SpeechSynthesisVoice[];
  speech: { supported: boolean; state: SpeechState };
  onRead: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const danish = voices.filter(isDanish);
  const others = voices.filter((v) => !isDanish(v));

  return (
    <div ref={ref} className="relative">
      <Button variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Visning og oplæsning">
        <ALargeSmall /> <span className="max-sm:hidden">Visning</span>
      </Button>
      {open && (
        <div role="dialog" aria-label="Visning og oplæsning" className="absolute top-full right-0 z-40 mt-1.5 w-[300px] space-y-4 rounded-xl border border-border bg-surface p-4 shadow-pop animate-in">
          <Setting label="Skrift">
            <Segmented aria-label="Skrift" className="flex w-full [&>button]:flex-1 [&>button]:justify-center" value={settings.font} onChange={(font) => change({ font })} options={FONT_OPTIONS} />
          </Setting>
          <Setting label="Størrelse">
            <div className="flex items-center gap-2">
              <Button size="icon-sm" variant="secondary" aria-label="Mindre skrift" disabled={settings.size <= 13} onClick={() => change({ size: settings.size - 1 })}>
                <Minus />
              </Button>
              <span className="w-12 text-center text-[13px] text-fg tabular-nums">{settings.size} px</span>
              <Button size="icon-sm" variant="secondary" aria-label="Større skrift" disabled={settings.size >= 26} onClick={() => change({ size: settings.size + 1 })}>
                <Plus />
              </Button>
            </div>
          </Setting>
          <Setting label="Linjeafstand">
            <Segmented
              aria-label="Linjeafstand"
              className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
              value={String(settings.leading)}
              onChange={(v) => change({ leading: Number(v) })}
              options={[
                { value: '1.5', label: 'Tæt' },
                { value: '1.7', label: 'Normal' },
                { value: '2', label: 'Luftig' },
              ]}
            />
          </Setting>
          <Setting label="Bredde">
            <Segmented
              aria-label="Bredde"
              className="flex w-full [&>button]:flex-1 [&>button]:justify-center"
              value={settings.width}
              onChange={(width) => change({ width })}
              options={[
                { value: 'narrow', label: 'Smal' },
                { value: 'normal', label: 'Normal' },
                { value: 'wide', label: 'Bred' },
              ]}
            />
          </Setting>

          <div className="border-t border-border pt-4">
            <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-fg">
              <Volume2 className="size-4" /> Oplæsning
            </div>
            {speech.supported ? (
              <div className="space-y-3">
                <Setting label="Stemme">
                  <Select value={settings.voice} onChange={(e) => change({ voice: e.target.value })} aria-label="Stemme">
                    <option value="">{danish.length ? 'Automatisk (dansk)' : 'Automatisk'}</option>
                    {danish.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name}
                      </option>
                    ))}
                    {others.length > 0 && (
                      <optgroup label="Andre sprog">
                        {others.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </Select>
                  {!danish.length && voices.length > 0 && <p className="mt-1 text-[12px] text-fg-muted">{isMobile ? 'Din telefon' : 'Din browser'} har ingen dansk stemme. Du kan tilføje en i systemets indstillinger for tale.</p>}
                </Setting>
                <Setting label={`Hastighed – ${settings.rate.toLocaleString('da-DK', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}×`}>
                  <input type="range" min={0.5} max={2} step={0.1} value={settings.rate} onChange={(e) => change({ rate: Number(e.target.value) })} aria-label="Hastighed" className="w-full accent-[var(--color-accent)]" />
                </Setting>
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    onRead();
                    setOpen(false);
                  }}
                >
                  <Play /> {speech.state === 'idle' ? 'Læs siden op' : 'Læs siden op forfra'}
                </Button>
                <p className="text-[12px] text-fg-muted">Tip: Markér noget tekst og vælg «Læs op herfra».</p>
              </div>
            ) : (
              <p className="text-[12.5px] text-fg-muted">{isMobile ? 'Din telefon' : 'Din browser'} kan ikke læse op.</p>
            )}
          </div>

          <button type="button" className="text-[12.5px] text-fg-muted underline hover:text-fg" onClick={() => change({ ...DEFAULT_SETTINGS, voice: settings.voice, rate: settings.rate })}>
            Nulstil visning
          </button>
        </div>
      )}
    </div>
  );
}

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-[12px] font-medium text-fg-muted">{label}</div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- read-aloud controls

export function SpeechBar({ state, onPause, onResume, onStop, onPrev, onNext }: { state: SpeechState; onPause: () => void; onResume: () => void; onStop: () => void; onPrev: () => void; onNext: () => void }) {
  if (state === 'idle') return null;
  return (
    <div className="pointer-events-none sticky bottom-4 z-30 mt-6 flex justify-center mobile:bottom-[calc(var(--chrome-bottom)+1rem)]">
      <div role="toolbar" aria-label="Oplæsning" className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-surface/95 px-2 py-1.5 shadow-pop backdrop-blur animate-in">
        <span className="mr-1 ml-2 flex items-center gap-1.5 text-[12.5px] font-medium text-fg-muted">
          <Volume2 className="size-4" /> Læser op
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Forrige afsnit" onClick={onPrev}>
          <SkipBack />
        </Button>
        {state === 'playing' ? (
          <Button variant="secondary" size="icon-sm" aria-label="Pause" onClick={onPause}>
            <Pause />
          </Button>
        ) : (
          <Button variant="secondary" size="icon-sm" aria-label="Fortsæt" onClick={onResume}>
            <Play />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Næste afsnit" onClick={onNext}>
          <SkipForward />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Stop oplæsning" onClick={onStop}>
          <Square />
        </Button>
      </div>
    </div>
  );
}

export function CloseButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
      <X />
    </Button>
  );
}
