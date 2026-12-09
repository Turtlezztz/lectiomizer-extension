// "Relateret på studienet.dk": a few articles on studienet.dk about the
// lesson, assignment or book page being shown (src/lib/studienet.ts).
// Shown on lessons, assignments, homework and in the iBog reader.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, ChevronDown, Library, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { isExtension } from '@/lib/storage';
import { studienetOn, useSettings } from '@/lib/settings';
import {
  firstStudienetQuery, hasStudienetAccess, requestStudienetAccess, searchStudienet, studienetCategory, studienetSearchUrl, type StudienetArticle,
} from '@/lib/studienet';

export const STUDIENET_ACCESS_KEY = ['studienet-access'];

/** Whether the field is on, and the browser lets the extension ask studienet.dk. */
export function useStudienetAccess() {
  const { settings } = useSettings();
  const client = useQueryClient();
  const on = studienetOn(settings);
  const access = useQuery({ queryKey: STUDIENET_ACCESS_KEY, queryFn: hasStudienetAccess, enabled: on && isExtension, staleTime: Infinity });
  /** Call in a click handler. */
  const grant = async () => {
    const granted = await requestStudienetAccess();
    client.setQueryData(STUDIENET_ACCESS_KEY, granted);
    return granted;
  };
  return { on, granted: access.data === true, checked: access.isSuccess, grant };
}

interface Props {
  /** What the page is about, best first: its title, its forløb, … The first one that makes a search is used. */
  topics: Array<string | null | undefined>;
  /** The hold(s) or subject names, for studienet's subject filter. */
  subjects?: Array<string | null | undefined>;
  /** `card`: its own card. `inline`: one line of links under homework, only once results are in. */
  variant?: 'card' | 'inline';
  className?: string;
}

export function StudienetRelated({ topics, subjects = [], variant = 'card', className }: Props) {
  const { settings, update } = useSettings();
  const collapsed = settings.studienetCollapsed === true;
  const { on, granted, checked, grant } = useStudienetAccess();
  const holds = subjects.filter((s): s is string => !!s);
  const query = on ? firstStudienetQuery(topics, holds) : null;
  const category = studienetCategory(...holds);
  const results = useQuery({
    queryKey: ['studienet', query, category],
    queryFn: ({ signal }) => searchStudienet(query!, category, signal),
    enabled: !!query && granted,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });

  if (!query) return null;
  const searchUrl = studienetSearchUrl(query, category);

  if (variant === 'inline') {
    const articles = results.data?.articles.slice(0, 3) ?? [];
    if (!granted || !articles.length) return null;
    return (
      <p className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12.5px] text-fg-subtle', className)}>
        <span className="inline-flex items-center gap-1.5 self-center"><Library className="size-3.5" /> Studienet:</span>
        {articles.map((a, i) => (
          <span key={a.url} className="min-w-0">
            <a href={a.url} target="_blank" rel="noreferrer" className="font-medium text-fg-muted hover:text-accent-soft-fg hover:underline">{a.title}</a>
            {i < articles.length - 1 && <span aria-hidden> ·</span>}
          </span>
        ))}
      </p>
    );
  }

  // Outside the extension (or before the browser has answered) only the search link can be offered.
  if (isExtension && !checked) return null;
  if (granted && results.isSuccess && !results.data.articles.length) return null;

  return (
    <Card className={cn('overflow-hidden', className)}>
      {/* Folds in to its heading; the choice holds on every page. Turned off entirely under Indstillinger. */}
      <h2>
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => update({ studienetCollapsed: !collapsed })}
          className={cn('flex w-full items-start gap-3 px-5 pt-4 text-left transition-colors hover:bg-surface-2/50', collapsed ? 'pb-4' : 'pb-3')}
        >
          <span className="mt-0.5 text-fg-subtle [&_svg]:size-4"><Library /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold tracking-[-0.01em] text-fg">Relateret på studienet.dk</span>
            <span className="mt-0.5 block truncate text-[13px] font-normal text-fg-muted">Noter og artikler om „{query}“</span>
          </span>
          <ChevronDown aria-hidden className={cn('mt-0.5 size-4 shrink-0 text-fg-subtle transition-transform duration-200', collapsed && '-rotate-90')} />
        </button>
      </h2>

      {collapsed ? null : !granted ? (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-4">
          {isExtension && (
            <Button size="sm" variant="soft" onClick={() => void grant()}>
              <Library /> Vis artikler
            </Button>
          )}
          <Button size="sm" variant="ghost" asChild>
            <a href={searchUrl} target="_blank" rel="noreferrer"><Search /> Søg på studienet.dk</a>
          </Button>
        </div>
      ) : results.isPending ? (
        <div className="space-y-3 px-5 pb-5" aria-busy="true" aria-label="Henter artikler fra studienet.dk">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3.5 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          ))}
        </div>
      ) : results.isError ? (
        <p className="px-5 pb-4 text-[13px] text-fg-muted">
          Kunne ikke hente artikler lige nu.{' '}
          <a href={searchUrl} target="_blank" rel="noreferrer" className="font-medium text-accent-soft-fg hover:underline">Søg på studienet.dk</a>
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border border-t border-border">
            {results.data.articles.map((a) => <ArticleRow key={a.url} article={a} />)}
          </ul>
          <a href={results.data.searchUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 border-t border-border bg-surface-2/50 px-5 py-2.5 text-[12.5px] font-medium text-fg-muted hover:text-fg">
            {results.data.total > results.data.articles.length ? `Se alle ${results.data.total} resultater` : 'Søg videre'} på studienet.dk <ArrowUpRight className="size-3.5" />
          </a>
        </>
      )}
    </Card>
  );
}

function ArticleRow({ article }: { article: StudienetArticle }) {
  const meta = [article.kind, article.subject].filter(Boolean).join(' · ');
  return (
    <li>
      <a href={article.url} target="_blank" rel="noreferrer" className="group flex items-start gap-3 px-5 py-2.5 hover:bg-surface-2">
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] leading-snug font-medium text-fg group-hover:text-accent-soft-fg">{article.title}</p>
          {meta && <p className="mt-0.5 truncate text-[12px] text-fg-subtle">{meta}</p>}
        </div>
        <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 mobile:opacity-100" />
      </a>
    </li>
  );
}
