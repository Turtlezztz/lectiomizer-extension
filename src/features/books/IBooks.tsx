// The student's iBøger from ibog.dk (Systime, Gyldendal, Praxis …): search,
// favourites on top, and "Fortsæt" for the books they were reading.
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { BookOpen, ExternalLink, KeyRound, LibraryBig, LogIn, Search, Star } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/states';
import { IBOG_LOGIN_URL, IbogLoginError, IbogPermissionError, originFor, requestIbogAccess, type IBook } from '@/lib/ibog/client';
import { IBOG_HOME, IBOG_ORIGINS } from '@/lib/ibog/origins';
import { searchBooks, subjectsOf } from '@/lib/ibog/shelf';
import { cn } from '@/lib/cn';
import { useFavorites, useLibrary, useProgress, type Progress } from './ibog';

const PAGE = 48;

/** Opens a book in the reader; asks for its host first when it's on a site we don't know yet. Call from a click. */
export function useOpenBook() {
  const navigate = useNavigate();
  return (host: string) => {
    const origin = originFor(host);
    if (IBOG_ORIGINS.includes(origin)) return navigate(`/books/read/${host}`);
    requestIbogAccess([origin]).then((ok) => ok && navigate(`/books/read/${host}`));
  };
}

export function IbogAccessCard({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof IbogPermissionError) {
    return (
      <Card>
        <EmptyState
          icon={<KeyRound />}
          title="Læs dine iBøger i Lectiomizer"
          description="Giv Lectiomizer lov til at hente dine bøger fra ibog.dk og forlagenes sider (Systime, Gyldendal, Praxis m.fl.). Bøgerne hentes direkte fra forlaget med dit eget login."
          action={
            <Button variant="primary" onClick={() => requestIbogAccess(error.origins).then((ok) => ok && onRetry())}>
              Giv adgang
            </Button>
          }
        />
      </Card>
    );
  }
  if (error instanceof IbogLoginError) {
    return (
      <Card>
        <EmptyState
          icon={<LogIn />}
          title="Log ind på ibog.dk"
          description="Log ind med Unilogin på ibog.dk, og kom så tilbage hertil. Så henter Lectiomizer dine bøger."
          action={
            <Button variant="primary" asChild>
              <a href={IBOG_LOGIN_URL} target="_blank" rel="noreferrer">
                <LogIn /> Log ind med Unilogin
              </a>
            </Button>
          }
        />
      </Card>
    );
  }
  return (
    <Card>
      <EmptyState
        icon={<LibraryBig />}
        title="Kunne ikke hente fra ibog.dk"
        description={error instanceof Error ? error.message : 'Ukendt fejl'}
        action={
          <div className="flex gap-2">
            <Button size="sm" onClick={onRetry}>
              Prøv igen
            </Button>
            <Button size="sm" variant="ghost" asChild>
              <a href={IBOG_HOME} target="_blank" rel="noreferrer">
                <ExternalLink /> Åbn ibog.dk
              </a>
            </Button>
          </div>
        }
      />
    </Card>
  );
}

export function IBooks() {
  const { data, isPending, error, refetch } = useLibrary();
  const { favorites, toggle } = useFavorites();
  const { progress } = useProgress();
  const open = useOpenBook();
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [shown, setShown] = useState(PAGE);
  const deferred = useDeferredValue(query);

  const books = data?.books ?? [];
  const byHost = useMemo(() => new Map(books.map((b) => [b.host, b])), [books]);
  const subjects = useMemo(() => subjectsOf(books), [books]);
  const searching = !!deferred.trim() || !!subject;
  const results = useMemo(() => searchBooks(books, deferred, favorites, subject), [books, deferred, favorites, subject]);
  const favBooks = favorites.map((h) => byHost.get(h)).filter((b): b is IBook => !!b);
  const reading = Object.entries(progress)
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([host, p]) => ({ book: byHost.get(host), p }))
    .filter((r): r is { book: IBook; p: Progress } => !!r.book)
    .slice(0, 4);
  const rest = searching ? results : results.filter((b) => !favorites.includes(b.host));

  if (isPending)
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-busy="true">
      <span className="sr-only">Indlæser iBøger…</span>
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="aspect-[5/2]" />
        ))}
      </div>
    );
  if (error) return <IbogAccessCard error={error} onRetry={() => refetch()} />;

  const card = (b: IBook) => <BookCard key={b.host} book={b} favorite={favorites.includes(b.host)} onToggle={() => toggle(b.host)} onOpen={() => open(b.host)} progress={progress[b.host]} />;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder={`Søg i ${books.length} iBøger – titel, fag, forlag …`}
            aria-label="Søg i iBøger"
            className="pl-9"
          />
        </div>
        <Select
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            setShown(PAGE);
          }}
          aria-label="Fag"
          className="w-44"
        >
          <option value="">Alle fag</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>

      {!searching && reading.length > 0 && (
        <section>
          <SectionTitle>Fortsæt med at læse</SectionTitle>
          <div className="grid gap-2 sm:grid-cols-2">
            {reading.map(({ book, p }) => (
              <button key={book.host} type="button" onClick={() => open(book.host)} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-2.5 text-left shadow-card transition-colors hover:border-border-strong hover:bg-surface-2">
                <Cover book={book} className="w-24 shrink-0 rounded-md" />
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-medium text-fg">{book.title}</div>
                  <div className="truncate text-[12.5px] text-fg-muted">{p.title || 'Forsiden'}</div>
                </div>
                <BookOpen className="ml-auto size-4 shrink-0 text-fg-subtle" />
              </button>
            ))}
          </div>
        </section>
      )}

      {!searching && favBooks.length > 0 && (
        <section>
          <SectionTitle count={favBooks.length}>Favoritter</SectionTitle>
          <Grid>{favBooks.map(card)}</Grid>
        </section>
      )}

      <section>
        <SectionTitle count={rest.length}>{searching ? 'Resultater' : favBooks.length ? 'Alle andre iBøger' : 'Alle dine iBøger'}</SectionTitle>
        {rest.length ? (
          <>
            <Grid>{rest.slice(0, shown).map(card)}</Grid>
            {rest.length > shown && (
              <div className="mt-5 flex justify-center">
                <Button onClick={() => setShown((n) => n + PAGE * 2)}>Vis flere ({rest.length - shown})</Button>
              </div>
            )}
          </>
        ) : (
          <Card>
            <EmptyState icon={<Search />} title={searching ? 'Ingen bøger passer på søgningen' : 'Ingen iBøger'} description={searching ? 'Prøv et andet ord, eller vælg "Alle fag".' : 'Din konto på ibog.dk har ingen bøger endnu.'} />
          </Card>
        )}
      </section>
    </div>
  );
}

function SectionTitle({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h2 className="mb-3 flex items-baseline gap-2 text-[15px] font-semibold text-fg">
      {children}
      {count != null && <span className="text-[13px] font-normal text-fg-subtle tabular-nums">{count}</span>}
    </h2>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

function Cover({ book, className }: { book: IBook; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    // ibog.dk's covers are banners (300×120).
    <div className={cn('relative aspect-[5/2] overflow-hidden bg-surface-3 shadow-sm ring-1 ring-black/5', className)}>
      {book.cover && !failed ? (
        <img src={book.cover} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center p-2 text-center text-[11px] font-medium text-fg-muted">{book.title}</div>
      )}
    </div>
  );
}

function BookCard({ book, favorite, onToggle, onOpen, progress }: { book: IBook; favorite: boolean; onToggle: () => void; onOpen: () => void; progress?: Progress }) {
  const meta = [book.subjects.join(', '), book.levels.length ? book.levels.join('/') : ''].filter(Boolean).join(' · ');
  return (
    <div className="group relative min-w-0">
      <button type="button" onClick={onOpen} className="block w-full text-left" title={book.title}>
        <Cover book={book} className="rounded-md transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:shadow-md" />
        <div className="mt-2 truncate text-[14px] leading-snug font-medium text-fg">{book.title}</div>
        <div className="mt-0.5 truncate text-[12px] text-fg-muted">{progress ? `Læser: ${progress.title || 'Forsiden'}` : meta || book.publisher}</div>
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={favorite}
        aria-label={favorite ? `Fjern ${book.title} fra favoritter` : `Føj ${book.title} til favoritter`}
        className={cn(
          'absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-surface/90 shadow-sm ring-1 ring-black/5 backdrop-blur transition-opacity mobile:size-10',
          favorite ? 'text-warning opacity-100' : 'text-fg-muted opacity-0 group-hover:opacity-100 mobile:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
        )}
      >
        <Star className={cn('size-4', favorite && 'fill-current')} />
      </button>
    </div>
  );
}
