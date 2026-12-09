// The phone app's search: what the extension's command palette finds (the pages, and the
// assignments, messages, people … already loaded), as a page with the keyboard below it.
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Search, SearchX, X } from 'lucide-react';
import { searchItems, type SearchItem } from '@/app/CommandPalette';
import { Page, usePageBar } from '@/components/ui/page';
import { EmptyState } from '@/components/ui/states';
import { ListGroup, RowContent, rowClass } from './list';

export default function SearchPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  // The query lives in the address, so coming back from a result shows the same results.
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const setQ = (value: string) => setParams(value ? { q: value } : {}, { replace: true });
  // No search or bell button on the search page itself.
  usePageBar({ title: 'Søg', actions: [] });

  const groups = useMemo(() => {
    const out: Array<[string, SearchItem[]]> = [];
    for (const item of searchItems(client, (to) => navigate(to), q, 60)) {
      const group = out.find(([label]) => label === item.group);
      if (group) group[1].push(item);
      else out.push([item.group, [item]]);
    }
    return out;
  }, [client, navigate, q]);

  return (
    <Page className="max-w-[720px] pt-0 fold:pt-0">
      <div className="sticky top-[var(--chrome-top)] z-10 -mx-4 mb-3 bg-bg/90 px-4 py-2.5 backdrop-blur-md fold:-mx-6 fold:px-6">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-fg-subtle" />
          <input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            // Only when starting a search: back from a result, the results matter more than the keyboard.
            autoFocus={!q}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="Søg i sider, opgaver og beskeder…"
            aria-label="Søg"
            className="h-11 w-full rounded-xl border border-border bg-surface pr-11 pl-10 text-fg shadow-card outline-none placeholder:text-fg-subtle focus:border-accent focus:ring-3 focus:ring-accent/15 [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" aria-label="Ryd søgning" onClick={() => setQ('')} className="absolute top-0 right-0 flex size-11 items-center justify-center text-fg-subtle">
              <X className="size-[18px]" />
            </button>
          )}
        </div>
      </div>
      {!groups.length && <EmptyState icon={<SearchX />} title="Ingen resultater" description="Søgningen finder sider og det, du allerede har haft åbent: opgaver, beskeder, elever, lærere, hold og dokumenter." />}
      {groups.map(([label, items]) => (
        <ListGroup key={label} label={label}>
          {items.map((item) => (
            <button key={item.id} type="button" onClick={item.run} className={rowClass}>
              <RowContent label={item.label} hint={item.hint} />
            </button>
          ))}
        </ListGroup>
      ))}
    </Page>
  );
}
