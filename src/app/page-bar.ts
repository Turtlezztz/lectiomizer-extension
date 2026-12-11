// What the page on screen wants in the phone app's top bar: its title and, if it
// has any, its own buttons. Pages say so with usePageBar (PageHeader does it for
// its title); the phone shell reads it. In the extension nothing reads it.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { isMobile } from '@/lib/platform';

/** The top bar's fixed set of icons (the native shells have a symbol for each, see NativeIcon in src/mobile/plugins.ts). */
export type BarIcon = 'search' | 'bell' | 'settings' | 'share' | 'refresh' | 'add' | 'close';

export interface BarAction {
  id: string;
  icon: BarIcon;
  /** Read aloud, and the tooltip where there is one. */
  label: string;
  onSelect: () => void;
}

export interface PageBar {
  /** Shown in the top bar instead of the route's standard title ("Karakterer", "Lektion" …). */
  title?: string;
  /** Trailing buttons, at most two. They replace the shell's own (search and notifications); [] shows none. */
  actions?: BarAction[];
  /**
   * false: the page brings its own heading (Skema's date, the chat's conversation). Where there is
   * no top bar (iOS) the shell then draws no title row above it, only a back button when there is one.
   */
  heading?: boolean;
}

// Several components can speak at once (a page and the PageHeader inside it). Effects run
// child first, so the later entry – the outer component – wins field by field.
const entries = new Map<symbol, PageBar>();
const listeners = new Set<() => void>();
let current: PageBar = {};

function publish() {
  const next: PageBar = {};
  for (const bar of entries.values()) {
    if (bar.title != null) next.title = bar.title;
    if (bar.actions) next.actions = bar.actions;
    if (bar.heading != null) next.heading = bar.heading;
  }
  current = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Tell the phone app's top bar about this page. Does nothing in the extension.
 * `title` may be undefined while the page loads; the route's standard title shows meanwhile.
 */
export function usePageBar({ title, actions, heading }: PageBar) {
  const owner = useRef(Symbol('page-bar')).current;
  // The buttons' handlers are new on every render; the bar only needs telling when what it shows changes.
  const handlers = useRef(actions);
  handlers.current = actions;
  const shape = actions ? JSON.stringify(actions.map((a) => [a.id, a.icon, a.label])) : null;
  useLayoutEffect(() => {
    if (!isMobile) return;
    const shown = (JSON.parse(shape ?? 'null') as Array<[string, BarIcon, string]> | null)?.slice(0, 2).map(([id, icon, label]) => ({
      id,
      icon,
      label,
      onSelect: () => handlers.current?.find((a) => a.id === id)?.onSelect(),
    }));
    // set() keeps an existing entry's place, so a title that changes doesn't jump ahead of the others.
    entries.set(owner, { title: title || undefined, actions: shown, heading });
    publish();
  }, [owner, title, shape, heading]);
  useLayoutEffect(
    () => () => {
      if (entries.delete(owner)) publish();
    },
    [owner],
  );
}

/** For the shell: what the current page asked for. */
export const usePageBarValue = (): PageBar => useSyncExternalStore(subscribe, () => current);
