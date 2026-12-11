import { createContext, useContext } from 'react';
import type { NavState } from './tabs';

export const ShellContext = createContext<{ nav: NavState; split: boolean } | null>(null);

/** The tabs' state and whether Mere shows its menu beside the page, for the pages that belong to the shell. */
export function useShell() {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error('useShell outside MobileShell');
  return shell;
}
