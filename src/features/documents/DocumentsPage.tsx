// Dokumenter: Lectio's folder tree on the left, the open folder's files on the
// right. Files open in the app (preview or their own page), can be uploaded by
// dragging them onto the list, searched, sorted and moved between folders.
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  ArrowDownWideNarrow, ArrowUpNarrowWide, CheckCircle2, ChevronDown, ChevronRight, CloudUpload, Download, ExternalLink, Eye, FileUp, FolderInput, FolderOpen, FolderPlus, LoaderCircle, Pencil, Search, X, XCircle,
} from 'lucide-react';
import { usePageAction } from '@/app/command-actions';
import { Page, PageHeader } from '@/components/ui/page';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useSchoolId } from '@/lib/lectio/query';
import { documentsPath, pageUrl } from '@/lib/lectio/paths';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { isMobile } from '@/lib/platform';
import { useDarkClass } from '@/features/schedule/hooks';
import {
  filterDocuments, findFolders, openFor, pathTo, sortDocuments, uploadToFolder, useDocumentSearch, useFolder, useMoveDocuments, useRefreshDocuments,
  type DocumentRow, type FolderData, type FolderNode, type SortKey,
} from './model';
import type { Loaded } from '@/lib/lectio/query';
import { DocIcon, ErrorText, PreviewDialog, folderIcon, usePreview } from './parts';

const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: 'date', label: 'Dato' },
  { value: 'name', label: 'Navn' },
  { value: 'size', label: 'Størrelse' },
  { value: 'changedBy', label: 'Ændret af' },
];

const fmtDay = (d: Date) => `${fmtDate(d)}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;

export default function DocumentsPage() {
  useDarkClass();
  const school = useSchoolId();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const folderParam = params.get('folder');
  const { data: loaded, isPending, isFetching, isPlaceholderData, error, refetch } = useFolder(folderParam);
  const data = loaded?.data;
  const lectioUrl = pageUrl(school, documentsPath(data?.id || folderParam));

  // The tree stays while another folder loads.
  const [tree, setTree] = useState<FolderNode[]>([]);
  useEffect(() => {
    if (data?.tree.length) setTree(data.tree);
  }, [data?.tree]);

  const open = (id: string) => {
    setParams(id ? { folder: id } : {}, { replace: false });
  };

  const current = data && !isPlaceholderData ? data : null;
  const path = data ? pathTo(tree, data.id) : [];
  const [treeOpen, setTreeOpen] = useState(false);
  const newFolder = current?.canCreateFolder ? () => navigate(`/documents/folders/new?parent=${encodeURIComponent(current.id)}`) : undefined;
  const newFile = current?.canUpload ? () => navigate(`/documents/new?folder=${encodeURIComponent(current.id)}`) : undefined;
  usePageAction('Ny mappe', newFolder);
  usePageAction('Ny fil', newFile);

  return (
    <Page wide>
      <PageHeader
        title="Dokumenter"
        description="Dine egne filer, holdenes materialer og filerne fra dine lektioner"
        actions={
          <>
            {newFolder && (
              <Button size="sm" onClick={newFolder}>
                <FolderPlus /> Ny mappe
              </Button>
            )}
            {newFile && (
              <Button size="sm" variant="primary" onClick={newFile}>
                <FileUp /> Ny fil
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild>
              <a href={lectioUrl} target="_blank" rel="noreferrer">
                <ExternalLink /> Åbn i Lectio
              </a>
            </Button>
          </>
        }
      />
      {error && !data ? (
        <Card>
          <ErrorState error={error} onRetry={() => refetch()} href={lectioUrl} />
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(240px,300px)_1fr]">
          <Card className="overflow-hidden lg:sticky lg:top-4">
            <button
              type="button"
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-[13.5px] font-medium text-fg lg:hidden"
              aria-expanded={treeOpen}
              onClick={() => setTreeOpen((o) => !o)}
            >
              <FolderOpen className="size-4 text-fg-subtle" />
              <span className="min-w-0 flex-1 truncate">{data?.title || 'Mapper'}</span>
              <ChevronDown className={cn('size-4 text-fg-subtle transition-transform', treeOpen && 'rotate-180')} />
            </button>
            <div className={cn('border-t border-border lg:block lg:border-t-0', !treeOpen && 'max-lg:hidden')}>
              {tree.length ? (
                <FolderTree
                  tree={tree}
                  currentId={data?.id || ''}
                  onOpen={(id) => {
                    setTreeOpen(false);
                    open(id);
                  }}
                />
              ) : (
                <div className="space-y-2 p-3" aria-busy="true">
                  {Array.from({ length: 8 }, (_, i) => (
                    <Skeleton key={i} className="h-7" />
                  ))}
                </div>
              )}
            </div>
          </Card>
          {isPending || !data ? (
            <Card className="space-y-3 p-5" aria-busy="true" aria-label="Indlæser dokumenter">
              <Skeleton className="h-6 w-48" />
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </Card>
          ) : (
            <FolderView
              key={data.id}
              loaded={loaded!}
              path={path}
              loading={isFetching && isPlaceholderData}
              onOpen={open}
              onEditFolder={() => navigate(`/documents/folders/${encodeURIComponent(data.id)}`)}
            />
          )}
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- tree

function FolderTree({ tree, currentId, onOpen }: { tree: FolderNode[]; currentId: string; onOpen: (id: string) => void }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => openFor(tree, currentId));
  const [filter, setFilter] = useState('');
  // Keep the open folder visible when it changes (e.g. from a link or the back button).
  useEffect(() => {
    setExpanded((prev) => new Set([...prev, ...openFor(tree, currentId)]));
  }, [tree, currentId]);
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const found = findFolders(tree, filter, 30);

  return (
    <nav aria-label="Mapper" className="p-2">
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-subtle" />
        <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find mappe" aria-label="Find mappe" className="h-8 pl-8 text-[13px]" />
      </div>
      {filter.trim() ? (
        found.length ? (
          <ul className="space-y-0.5">
            {found.map(({ node, path }) => (
              <li key={node.id}>
                <FolderButton
                  node={node}
                  current={node.id === currentId}
                  depth={0}
                  hint={path.length > 1 ? path.slice(0, -1).map((n) => n.title).join(' / ') : undefined}
                  onClick={() => {
                    setFilter('');
                    onOpen(node.id);
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-2 py-3 text-[13px] text-fg-muted">Ingen mapper hedder det.</p>
        )
      ) : (
        <ul className="space-y-0.5">
          {tree.map((node) => (
            <TreeItem key={node.id} node={node} depth={0} currentId={currentId} expanded={expanded} onToggle={toggle} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </nav>
  );
}

function TreeItem({ node, depth, currentId, expanded, onToggle, onOpen }: { node: FolderNode; depth: number; currentId: string; expanded: Set<string>; onToggle: (id: string) => void; onOpen: (id: string) => void }) {
  const isOpen = expanded.has(node.id);
  const hasChildren = node.children.length > 0;
  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: depth * 14 }}>
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            aria-label={isOpen ? `Luk ${node.title}` : `Åbn ${node.title}`}
            aria-expanded={isOpen}
            className="flex size-6 shrink-0 items-center justify-center rounded text-fg-subtle hover:bg-surface-2 hover:text-fg"
          >
            <ChevronRight className={cn('size-3.5 transition-transform', isOpen && 'rotate-90')} />
          </button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <FolderButton
          node={node}
          current={node.id === currentId}
          depth={depth}
          onClick={() => {
            onOpen(node.id);
            if (hasChildren && !isOpen) onToggle(node.id);
          }}
        />
      </div>
      {hasChildren && isOpen && (
        <ul className="space-y-0.5">
          {node.children.map((child) => (
            <TreeItem key={child.id} node={child} depth={depth + 1} currentId={currentId} expanded={expanded} onToggle={onToggle} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </li>
  );
}

function FolderButton({ node, current, onClick, hint }: { node: FolderNode; current: boolean; depth: number; onClick: () => void; hint?: string }) {
  const Icon = folderIcon(node.kind);
  return (
    <button
      type="button"
      onClick={onClick}
      title={node.description || node.title}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] transition-colors',
        current ? 'bg-accent-soft font-medium text-accent-soft-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
      )}
    >
      <Icon className={cn('size-3.5 shrink-0', current ? 'text-accent' : 'text-fg-subtle')} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{node.title}</span>
        {hint && <span className="block truncate text-[11.5px] font-normal text-fg-subtle">{hint}</span>}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- folder

interface Upload {
  key: string;
  file: File;
  state: 'waiting' | 'uploading' | 'done' | 'error';
  error?: string;
}

function FolderView({ loaded, path, loading, onOpen, onEditFolder }: { loaded: Loaded<FolderData>; path: FolderNode[]; loading: boolean; onOpen: (id: string) => void; onEditFolder: () => void }) {
  const data = loaded.data;
  const school = useSchoolId();
  const navigate = useNavigate();
  const refresh = useRefreshDocuments();
  const preview = usePreview();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'date', desc: true });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState('');
  const search = useDocumentSearch(data.id);
  const move = useMoveDocuments(loaded);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const searching = !!search.data && !search.isIdle;
  const source = searching ? search.data!.documents : data.documents;
  const shown = useMemo(() => sortDocuments(filterDocuments(source, searching ? '' : query), sort.key, sort.desc), [source, query, sort, searching]);
  const hasLessons = source.some((d) => d.lesson);
  const movable = !searching && !!data.move && data.documents.some((d) => d.select);
  const moveTargets = (data.move?.options ?? []).filter((o) => o.value && o.value !== data.id);

  // ---- upload: dropped or chosen files go one by one through Lectio's "Ny fil".
  const working = uploads.some((u) => u.state === 'waiting' || u.state === 'uploading');
  const addFiles = (files: FileList | null | undefined) => {
    if (!files?.length || !data.canUpload) return;
    const next = Array.from(files).map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, state: 'waiting' as const }));
    setUploads((prev) => [...prev.filter((u) => u.state !== 'done'), ...next]);
  };
  useEffect(() => {
    const nextUp = uploads.find((u) => u.state === 'waiting');
    if (!nextUp || uploads.some((u) => u.state === 'uploading')) return;
    setUploads((prev) => prev.map((u) => (u.key === nextUp.key ? { ...u, state: 'uploading' } : u)));
    uploadToFolder(school, data.id, nextUp.file)
      .then(() => {
        setUploads((prev) => prev.map((u) => (u.key === nextUp.key ? { ...u, state: 'done' } : u)));
        refresh();
      })
      .catch((e: unknown) => setUploads((prev) => prev.map((u) => (u.key === nextUp.key ? { ...u, state: 'error', error: e instanceof Error ? e.message : String(e) } : u))));
  }, [uploads, school, data.id, refresh]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const runSearch = (everywhere: boolean) => {
    if (!query.trim()) return;
    search.mutate({ query: query.trim(), everywhere });
  };

  const toggleAll = () => {
    const ids = shown.filter((d) => d.id && d.select).map((d) => d.id!);
    setSelected((prev) => (ids.every((id) => prev.has(id)) ? new Set() : new Set(ids)));
  };

  const doMove = () => {
    if (!moveTo || !selected.size) return;
    move.mutate({ ids: [...selected], to: moveTo }, { onSuccess: () => setSelected(new Set()) });
  };

  const openDoc = (doc: DocumentRow) => {
    if (doc.id && doc.editHref) navigate(`/documents/${encodeURIComponent(doc.id)}?folder=${encodeURIComponent(data.id)}`);
    else preview.open({ name: doc.name, href: doc.href, size: doc.size });
  };

  return (
    <Card
      className={cn('relative min-w-0 overflow-hidden transition-opacity', loading && 'opacity-60')}
      onDragOver={data.canUpload ? (e) => { e.preventDefault(); setDragging(true); } : undefined}
      onDragLeave={data.canUpload ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); } : undefined}
      onDrop={data.canUpload ? onDrop : undefined}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-accent bg-accent-soft/80 text-accent-soft-fg backdrop-blur-[1px]">
          <CloudUpload className="size-7" />
          <span className="text-[14px] font-medium">Slip filerne for at lægge dem i {data.title}</span>
        </div>
      )}
      <div className="border-b border-border px-5 pt-4 pb-4">
        {path.length > 1 && (
          <nav aria-label="Placering" className="mb-1 flex flex-wrap items-center gap-1 text-[12.5px] text-fg-subtle">
            {path.slice(0, -1).map((n) => (
              <span key={n.id} className="flex items-center gap-1">
                <button type="button" className="hover:text-fg hover:underline" onClick={() => onOpen(n.id)}>
                  {n.title}
                </button>
                <ChevronRight className="size-3" />
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-fg">{data.title || 'Dokumenter'}</h2>
            {data.description && <p className="mt-0.5 text-[13px] text-fg-muted">{data.description}</p>}
          </div>
          {data.canEditFolder && (
            <Button size="sm" variant="ghost" onClick={onEditFolder}>
              <Pencil /> Rediger mappe
            </Button>
          )}
          {data.canUpload && (
            <>
              <Button size="sm" onClick={() => fileInput.current?.click()} disabled={working}>
                <CloudUpload /> Upload
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </>
          )}
        </div>
        {(source.length > 0 || searching || data.search) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <form
              className="relative min-w-[200px] flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(true);
              }}
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (searching) search.reset();
                }}
                placeholder={data.search ? 'Filtrér mappen – Enter søger i alle dokumenter' : 'Filtrér mappen'}
                aria-label="Søg i dokumenter"
                className="pl-9"
              />
            </form>
            {data.search && (
              <Button size="md" variant="secondary" disabled={!query.trim() || search.isPending} onClick={() => runSearch(true)}>
                {search.isPending ? <LoaderCircle className="animate-spin" /> : <Search />} Søg overalt
              </Button>
            )}
            <span className="flex items-center gap-1">
              <Select aria-label="Sortér efter" value={sort.key} onChange={(e) => setSort((s) => ({ ...s, key: e.target.value as SortKey }))} className="w-[130px]">
                {SORTS.filter((s) => s.value !== 'changedBy' || source.some((d) => d.changedBy)).map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.value === 'date' && hasLessons ? 'Lektion' : s.label}
                  </option>
                ))}
              </Select>
              <Button
                size="icon"
                variant="ghost"
                aria-label={sort.desc ? 'Faldende – skift til stigende' : 'Stigende – skift til faldende'}
                title={sort.desc ? 'Faldende' : 'Stigende'}
                onClick={() => setSort((s) => ({ ...s, desc: !s.desc }))}
              >
                {sort.desc ? <ArrowDownWideNarrow /> : <ArrowUpNarrowWide />}
              </Button>
            </span>
          </div>
        )}
        {searching && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info-soft-fg">
            <Search className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              {search.data!.documents.length} {search.data!.documents.length === 1 ? 'dokument' : 'dokumenter'} i alle mapper matcher “{search.variables?.query}”
            </span>
            <Button size="sm" variant="ghost" onClick={() => search.reset()}>
              <X /> Ryd
            </Button>
          </div>
        )}
        <ErrorText error={search.error} />
      </div>

      {uploads.length > 0 && <UploadList uploads={uploads} onClear={() => setUploads((prev) => prev.filter((u) => u.state === 'waiting' || u.state === 'uploading'))} />}

      {movable && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2/60 px-5 py-2.5 text-[13px]">
          <span className="font-medium text-fg">{selected.size} valgt</span>
          <span className="flex-1" />
          {moveTargets.length ? (
            <>
              <Select aria-label="Flyt til mappe" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className="w-[200px]">
                <option value="">Flyt til …</option>
                {(data.move?.options ?? []).map((o) => (
                  <option key={o.value} value={o.value} disabled={o.value === data.id}>
                    {o.label === '\\' ? 'Øverste mappe' : o.label}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="primary" disabled={!moveTo || move.isPending} onClick={doMove}>
                {move.isPending ? <LoaderCircle className="animate-spin" /> : <FolderInput />} Flyt
              </Button>
            </>
          ) : (
            <span className="text-fg-muted">Opret en undermappe for at kunne flytte dokumenter.</span>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Fravælg
          </Button>
          {move.error && <ErrorText error={move.error} />}
        </div>
      )}

      {shown.length ? (
        <>
          {movable && (
            <div className="flex items-center gap-3 border-b border-border px-5 py-2 text-[12px] text-fg-subtle">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-accent)] mobile:size-5"
                aria-label="Vælg alle"
                checked={shown.filter((d) => d.select).every((d) => d.id && selected.has(d.id))}
                onChange={toggleAll}
              />
              <span>
                {shown.length} {shown.length === 1 ? 'dokument' : 'dokumenter'}
              </span>
            </div>
          )}
          <ul className="divide-y divide-border">
            {shown.map((doc, i) => (
              <DocumentItem
                key={(doc.id || doc.href) + i}
                doc={doc}
                folderId={data.id}
                selectable={movable && !!doc.select && !!doc.id}
                selected={!!doc.id && selected.has(doc.id)}
                onSelect={(on) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (on) next.add(doc.id!);
                    else next.delete(doc.id!);
                    return next;
                  })
                }
                onOpen={() => openDoc(doc)}
                onPreview={() => preview.open({ name: doc.name, href: doc.href, size: doc.size })}
              />
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={<FolderOpen />}
          title={query.trim() && source.length ? 'Ingen dokumenter matcher' : searching ? 'Ingen dokumenter fundet' : 'Mappen er tom'}
          description={
            query.trim() && source.length
              ? data.search
                ? 'Tryk Enter for at søge i alle dine dokumenter.'
                : undefined
              : data.empty && !/ingen tilgængelige/i.test(data.empty)
                ? data.empty
                : data.canUpload
                  ? isMobile ? 'Brug Upload for at lægge filer her.' : 'Træk filer hertil, eller brug Upload.'
                  : undefined
          }
        />
      )}
      <PreviewDialog file={preview.file} onClose={preview.close} />
    </Card>
  );
}

function DocumentItem({ doc, folderId, selectable, selected, onSelect, onOpen, onPreview }: { doc: DocumentRow; folderId: string; selectable: boolean; selected: boolean; onSelect: (on: boolean) => void; onOpen: () => void; onPreview: () => void }) {
  const meta = [
    doc.lesson,
    doc.changedBy && (doc.changedBy.teacher ? doc.changedBy.short : doc.changedBy.full.replace(/\s*\(.*\)$/, '')),
    doc.date && fmtDay(doc.date),
    doc.size,
  ].filter(Boolean);
  return (
    <li className={cn('group flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-surface-2/50', selected && 'bg-accent-soft/40')}>
      {selectable && (
        <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-accent)] mobile:size-5" aria-label={`Vælg ${doc.name}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} />
      )}
      <DocIcon name={doc.name} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[14px] font-medium text-fg group-hover:text-accent-soft-fg" title={doc.name}>
          {doc.name}
        </span>
        {doc.comment && <span className="block truncate text-[12.5px] text-fg-muted">{doc.comment}</span>}
        <span className="mt-0.5 block truncate text-[12px] text-fg-subtle tabular-nums" title={doc.changedBy?.full}>
          {meta.join(' · ')}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-0.5 sm:opacity-60 sm:group-hover:opacity-100 mobile:opacity-100">
        <Button variant="ghost" size="icon-sm" className="max-sm:hidden" aria-label={`Vis ${doc.name}`} title="Vis" onClick={onPreview}>
          <Eye />
        </Button>
        <Button variant="ghost" size="icon-sm" asChild>
          <a href={doc.href} target="_blank" rel="noreferrer" aria-label={`Hent ${doc.name}`} title="Hent">
            <Download />
          </a>
        </Button>
        {doc.id && doc.editHref && (
          <Button variant="ghost" size="icon-sm" className="max-sm:hidden" asChild>
            <Link to={`/documents/${encodeURIComponent(doc.id)}?folder=${encodeURIComponent(folderId)}`} aria-label={`Detaljer for ${doc.name}`} title="Detaljer og deling">
              <ChevronRight />
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}

function UploadList({ uploads, onClear }: { uploads: Upload[]; onClear: () => void }) {
  const finished = uploads.every((u) => u.state === 'done' || u.state === 'error');
  return (
    <div className="border-b border-border bg-surface-2/40 px-5 py-3">
      <div className="mb-1.5 flex items-center justify-between text-[12.5px] font-medium text-fg-muted">
        <span>Upload</span>
        {finished && (
          <button type="button" className="text-fg-subtle hover:text-fg" onClick={onClear}>
            Skjul
          </button>
        )}
      </div>
      <ul className="space-y-1">
        {uploads.map((u) => (
          <li key={u.key} className="flex items-center gap-2 text-[13px]">
            {u.state === 'done' ? (
              <CheckCircle2 className="size-4 shrink-0 text-success" />
            ) : u.state === 'error' ? (
              <XCircle className="size-4 shrink-0 text-danger" />
            ) : u.state === 'uploading' ? (
              <LoaderCircle className="size-4 shrink-0 animate-spin text-accent" />
            ) : (
              <CloudUpload className="size-4 shrink-0 text-fg-subtle" />
            )}
            <span className="min-w-0 flex-1 truncate text-fg">{u.file.name}</span>
            <span className={cn('shrink-0 text-[12px]', u.state === 'error' ? 'text-danger' : 'text-fg-subtle')}>
              {u.state === 'done' ? 'Lagt i mappen' : u.state === 'error' ? u.error : u.state === 'uploading' ? 'Uploader…' : 'Venter'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
