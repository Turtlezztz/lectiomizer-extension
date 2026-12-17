import { createContext, useContext, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SearchItem } from './CommandPalette';

export const PageActions = createContext<Dispatch<SetStateAction<SearchItem[]>> | null>(null);

/** Only mounted pages in the extension register actions. Omit the handler when a control is unavailable. */
export function usePageAction(label: string, run?: () => void) {
  const setActions = useContext(PageActions);
  const handler = useRef(run);
  const enabled = !!run;
  // Keep the latest page state without re-registering on every render.
  useLayoutEffect(() => { handler.current = run; });
  useLayoutEffect(() => {
    if (!setActions || !enabled) return;
    const item = { id: label, label, group: 'Handlinger', run: () => handler.current?.() };
    setActions((items) => [...items, item]);
    return () => setActions((items) => items.filter((i) => i !== item));
  }, [setActions, label, enabled]);
}
