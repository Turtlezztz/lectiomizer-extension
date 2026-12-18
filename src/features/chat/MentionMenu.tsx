// The @ menu above the chat's composer: pick a lesson, assignment, message,
// iBog or page to point the assistant at. The data is the app's own (same
// Lectio pages and cache as the other views) and only loads once the menu has
// been opened.
import { useEffect, useMemo, useRef } from 'react';
import { BookOpenText, CalendarDays, ClipboardList, LoaderCircle, Mail, UserX, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { PATHS } from '@/lib/lectio/paths';
import { useLectioPage } from '@/lib/lectio/query';
import { readAssignments } from '@/lib/lectio/readers/assignments.js';
import { readSchedule } from '@/lib/lectio/readers/schedule.js';
import { addDays, weekOf, weekPath } from '@/features/schedule/week';
import { toLessons, type RawLesson } from '@/features/schedule/lessons';
import { read as readMessages } from '@/features/messages/data';
import { listPath } from '@/features/messages/model';
import { useLibrary } from '@/features/books/ibog';
import type { AssignmentsData } from '@/features/assignments/model';
import { PAGE_ITEMS, assignmentItems, bookItems, filterItems, lessonItems, messageItems, type MentionGroup, type MentionItem } from './mention-items';

const readLessons = readSchedule as (doc: Document) => RawLesson[];
const readTasks = readAssignments as (doc: Document) => AssignmentsData;

const ICONS: Record<MentionGroup, LucideIcon> = {
  lessons: CalendarDays,
  assignments: ClipboardList,
  pages: UserX,
  messages: Mail,
  books: BookOpenText,
};

/** Everything the menu can offer; `enabled` false until the student first types @. */
export function useMentionItems(enabled: boolean): { items: MentionItem[]; loading: boolean } {
  const now = useMemo(() => new Date(), [enabled]);
  // The current week as the schedule page asks for it (same cache entry), and the next one.
  const thisWeek = useLectioPage(enabled ? PATHS.schedule : null, readLessons, { staleTime: 5 * 60_000 });
  const nextWeek = useLectioPage(enabled ? weekPath(PATHS.schedule, weekOf(addDays(now, 7))) : null, readLessons, { staleTime: 5 * 60_000 });
  const tasks = useLectioPage(enabled ? PATHS.assignments : null, readTasks, { staleTime: 5 * 60_000 });
  const messages = useLectioPage(enabled ? listPath(null) : null, readMessages);
  const library = useLibrary(enabled);

  const items = useMemo(() => {
    if (!enabled) return [];
    const lessons = toLessons([...(thisWeek.data?.data || []), ...(nextWeek.data?.data || [])]);
    return [
      ...lessonItems(lessons, now),
      ...assignmentItems(tasks.data?.data.assignments || [], now),
      ...PAGE_ITEMS,
      ...messageItems((messages.data?.data.messages || []).slice(0, 30)),
      ...bookItems(library.data?.books || []),
    ];
  }, [enabled, now, thisWeek.data, nextWeek.data, tasks.data, messages.data, library.data]);
  const loading = enabled && [thisWeek, nextWeek, tasks, messages].some((q) => q.isPending && q.fetchStatus !== 'idle');
  return { items, loading };
}

export interface MenuState {
  sections: ReturnType<typeof filterItems>;
  /** The sections' items in order, for the arrow keys. */
  flat: MentionItem[];
}

export function useMenu(items: MentionItem[], query: string | null): MenuState {
  return useMemo(() => {
    const sections = query === null ? [] : filterItems(items, query);
    return { sections, flat: sections.flatMap((s) => s.items) };
  }, [items, query]);
}

export function MentionMenu({ id, menu, active, loading, onPick, onHover }: { id: string; menu: MenuState; active: number; loading: boolean; onPick: (item: MentionItem) => void; onHover: (index: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const current = menu.flat[active];
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.key]);
  let index = -1;
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label="Nævn noget fra Lectio"
      className="absolute inset-x-0 bottom-full z-20 mb-2 max-h-[min(22rem,50dvh)] overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
      // Keep focus (and the caret) in the text field.
      onMouseDown={(e) => e.preventDefault()}
    >
      {menu.sections.map(({ group, items }) => {
        const Icon = ICONS[group.id];
        return (
          <div key={group.id} role="group" aria-label={group.title} className="py-0.5">
            <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium tracking-wide text-fg-subtle uppercase">{group.title}</div>
            {items.map((item) => {
              index++;
              const i = index;
              const selected = i === active;
              return (
                <div
                  key={item.key}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={selected}
                  onClick={() => onPick(item)}
                  onMouseMove={() => !selected && onHover(i)}
                  className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 mobile:py-2.5', selected && 'bg-surface-3/70')}
                >
                  <Icon className="size-4 shrink-0 text-fg-subtle" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] mobile:text-[15px]">{item.label}</div>
                    {item.detail && <div className="truncate text-[11.5px] text-fg-subtle mobile:text-[12.5px]">{item.detail}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
      {loading && (
        <p className="flex items-center gap-2 px-2.5 py-2 text-[12.5px] text-fg-subtle">
          <LoaderCircle className="size-3.5 animate-spin" /> Henter fra Lectio…
        </p>
      )}
      {!loading && !menu.flat.length && <p className="px-2.5 py-2 text-[12.5px] text-fg-subtle">Intet passer. Skriv videre for at spørge uden at nævne noget.</p>}
    </div>
  );
}
