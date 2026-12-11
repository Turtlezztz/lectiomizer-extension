// The contract between the web app and the two native shells (ios/, android/).
// Both shells implement exactly this; the web side talks to them only through
// these two plugins (plus Capacitor's own). Change it in all three places at once.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** Inside the iOS/Android app. False in a browser (`npm run dev:mobile`), where the web draws its own bars. */
export const isNativeApp: boolean = Capacitor.isNativePlatform();
export const nativePlatform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';

// ---------------------------------------------------------------- NativeChrome
// The native navigation around the web view: a bottom tab bar and a top bar.
// iOS: UITabBar + UINavigationBar (system look of the running iOS version).
// Android: Material 3 NavigationBar + TopAppBar.
//
// Layout rule: the web lays itself out with env(safe-area-inset-*) and nothing
// else. The shell guarantees those insets cover everything it draws (status bar,
// top bar, tab bar, home indicator, cutouts) – either by adding the bars to the
// web view's safe area (iOS, content scrolls under translucent bars) or by placing
// the web view between the bars (Android, insets are then 0 for them).

/** A fixed vocabulary; each shell maps it to its own symbols (SF Symbols / Material icons). */
export type NativeIcon = 'schedule' | 'homework' | 'assistant' | 'more' | 'search' | 'bell' | 'settings' | 'share' | 'refresh' | 'add' | 'close';

export interface NativeTab {
  id: string;
  title: string;
  icon: NativeIcon;
  /** '' or missing: no badge. */
  badge?: string;
}

export interface NativeBarAction {
  id: string;
  icon: NativeIcon;
  /** Accessibility label (and tooltip on Android). */
  label: string;
}

export interface NativeLayout {
  /** The web view's size in CSS px. */
  width: number;
  height: number;
  /**
   * compact: a phone, and a foldable's outer screen. expanded: 600px wide or more
   * (a foldable's inner screen, a tablet, landscape on a large phone).
   */
  widthClass: 'compact' | 'expanded';
  /** A foldable that is currently unfolded. False where the shell can't tell. */
  unfolded: boolean;
}

export interface NativeChromePlugin {
  /** Define (or redefine: titles, badges) the tab bar and which tab is selected. Never emits tabSelected. */
  setTabs(options: { tabs: NativeTab[]; selected: string }): Promise<void>;
  /** Select a tab from the web side (the route changed). Never emits tabSelected. */
  selectTab(options: { id: string }): Promise<void>;
  /**
   * The top bar for the current page. `canGoBack` shows the system back button
   * (emits backTapped). `actions` are trailing icon buttons (emit actionTapped); at most two.
   */
  setTopBar(options: { title: string; canGoBack: boolean; actions?: NativeBarAction[] }): Promise<void>;
  /** Show or hide the bars (login, onboarding, a full-screen reader). Both start hidden until setTabs. */
  setVisibility(options: { tabBar: boolean; topBar: boolean; animated?: boolean }): Promise<void>;
  /** Follow the app's theme setting. `accent` is #rrggbb for the selected tab and bar buttons. */
  setTheme(options: { mode: 'system' | 'light' | 'dark'; accent?: string }): Promise<void>;
  /** Whether the web app can go back in its own history: enables the edge-swipe (iOS) / system back (Android). */
  setCanGoBack(options: { canGoBack: boolean }): Promise<void>;
  getLayout(): Promise<NativeLayout>;

  /** The student tapped a tab. `reselected`: it was already selected (go to its first page / scroll to top). */
  addListener(event: 'tabSelected', cb: (e: { id: string; reselected: boolean }) => void): Promise<PluginListenerHandle>;
  /** Back button in the top bar, edge-swipe back (iOS) or system back (Android). The web navigates; the shell does nothing else. */
  addListener(event: 'backTapped', cb: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'actionTapped', cb: (e: { id: string }) => void): Promise<PluginListenerHandle>;
  /** Rotation, fold/unfold, split view, window resize. */
  addListener(event: 'layoutChanged', cb: (e: NativeLayout) => void): Promise<PluginListenerHandle>;
}

export const NativeChrome = registerPlugin<NativeChromePlugin>('NativeChrome');

// ---------------------------------------------------------------- WebSession
// A full-screen in-app browser that shares cookies with the app's HTTP client
// (the store CapacitorHttp uses). Used for Lectio's login (UniLogin/MitID),
// for Lectio pages we only link to, for outside links, and for OAuth sign-ins.
// The student's cookies stay on the device: they are only ever copied between
// the two local stores.

export interface WebSessionPlugin {
  /**
   * Present the browser on `url` with a native bar: page title, a close button and load progress.
   *
   * Cookies: before the first load, every cookie for `cookieDomains` (and their subdomains)
   * is copied from the HTTP client's store into the browser. When the browser closes – for
   * any reason – that domain's cookies are copied back, replacing what the HTTP client had.
   * (On Android both use one store; the copies are then no-ops.)
   *
   * `finishPattern` is a JavaScript regular expression source, matched case-insensitively
   * against the full URL of every main-frame navigation (including redirects) before the
   * request is sent. On a match the navigation is cancelled, the browser closes and the
   * call resolves `{ finished: true, url }` with the matching URL.
   *
   * If the student closes the browser: `{ finished: false, url }` with the last committed URL.
   * Only one browser at a time: a second `open` while one is showing rejects.
   */
  open(options: { url: string; title?: string; finishPattern?: string; cookieDomains?: string[] }): Promise<{ finished: boolean; url: string }>;
  /** Close the browser if it is showing (its `open` resolves `finished: false`). */
  close(): Promise<void>;
  /** Log out locally: delete the domains' cookies from both stores. */
  clearCookies(options: { domains: string[] }): Promise<void>;
}

export const WebSession = registerPlugin<WebSessionPlugin>('WebSession');
