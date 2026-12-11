// What the phone shell asks of its bars, whoever draws them: the native shell
// (NativeBars.tsx → NativeChrome) or, in a browser, the web (WebBars.tsx).
import type { BarAction } from '../page-bar';
import type { TabId } from './tabs';

export interface BarTab {
  id: TabId;
  title: string;
  /** '' or missing: no badge. */
  badge?: string;
}

/** A top bar button; `badge` is a count on it (only the web-drawn bar can show one, see the Mere tab's badge). */
export type ShellAction = BarAction & { badge?: string };

export interface BarsProps {
  tabs: BarTab[];
  selected: TabId;
  title: string;
  /** The top bar's back button. */
  canGoBack: boolean;
  /** The edge swipe (iOS) and the system back button (Android); can be on where the button isn't. */
  canSystemBack: boolean;
  /** Trailing buttons, at most two. */
  actions: ShellAction[];
  tabBar: boolean;
  topBar: boolean;
  theme: 'system' | 'light' | 'dark';
  /** A tab was tapped, selected or not. */
  onTab: (id: TabId) => void;
  onBack: () => void;
}
