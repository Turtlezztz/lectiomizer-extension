import { createContext, useContext, useId, useLayoutEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { SearchItem } from './CommandPalette';

export const PageActions = createContext<Dispatch<SetStateAction<SearchItem[]>> | null>(null);

type PageAction = (() => void) | { run?: () => void; focus: RefObject<HTMLElement | null> };

/** Only mounted pages in the extension register actions. Omit the action when a control is unavailable. */
export function usePageAction(label: string, action?: PageAction) {
  const setActions = useContext(PageActions);
  const id = useId();
  const run = typeof action === 'function' ? action : action?.run;
  const focusAfterClose = typeof action === 'object' ? action.focus : undefined;
  const handler = useRef(run);
  const enabled = !!action;
  // Keep the latest page state without re-registering on every render.
  useLayoutEffect(() => { handler.current = run; });
  useLayoutEffect(() => {
    if (!setActions || !enabled) return;
    const item = { id, label, group: 'Handlinger', focusAfterClose, run: () => handler.current?.() };
    setActions((items) => [...items, item]);
    return () => setActions((items) => items.filter((i) => i !== item));
  }, [setActions, id, label, enabled, focusAfterClose]);
}
