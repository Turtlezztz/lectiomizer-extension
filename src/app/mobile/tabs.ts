// The phone app's navigation model: four tabs over the one router the extension uses.
//
// Each tab has its own stack of pages. A page that isn't a tab's own first page
// (a lesson, a teacher, Karakterer …) belongs to the tab it was opened from, so a
// lesson opened from Skema stays under Skema and the same lesson opened from
// Lektier stays under Lektier. Switching tabs returns to the page that tab was on.
//
// Everything here is pure: the router's navigations come in as events (navReduce),
// and what the bars' buttons should do comes out as commands (selectTab, goBack).
// src/app/mobile/nav-store.ts connects it to the router.

export type TabId = 'schedule' | 'homework' | 'assistant' | 'more';

export interface Tab {
  id: TabId;
  title: string;
  /** The tab's first page. */
  root: string;
}

export const TABS: readonly Tab[] = [
  { id: 'schedule', title: 'Skema', root: '/schedule' },
  { id: 'homework', title: 'Lektier', root: '/homework' },
  { id: 'assistant', title: 'Assistent', root: '/chat' },
  { id: 'more', title: 'Mere', root: '/more' },
];

/** Where the system back button ends before it leaves the app (Android). */
export const START_TAB: TabId = 'schedule';

const rootOf = (tab: TabId) => TABS.find((t) => t.id === tab)!.root;

export const pathnameOf = (path: string) => path.replace(/[?#].*$/, '') || '/';

/**
 * The tab whose first level this page is, if any. Every conversation is the
 * Assistent's first level: the page itself switches between them.
 */
export function rootTabOf(pathname: string): TabId | null {
  if (pathname === '/chat' || pathname.startsWith('/chat/')) return 'assistant';
  return TABS.find((t) => t.root === pathname)?.id ?? null;
}

/** The tab a page belongs to when nothing says where it was opened from (a cold start on a link, a reload). */
export function homeTabOf(pathname: string): TabId {
  return rootTabOf(pathname) ?? (pathname.startsWith('/lesson/') ? 'schedule' : 'more');
}

/** One page in a tab's stack. `id` stays the same while the page does (scroll position is kept per id); `key` is the router's key for it right now. */
export interface Entry {
  id: number;
  key: string;
  /** pathname + search. */
  path: string;
}

export interface NavState {
  tab: TabId;
  stacks: Record<TabId, Entry[]>;
  nextId: number;
}

/**
 * Why the shell itself navigated; without one, the navigation is a link or a page's own navigate().
 * - switch: to another tab, back on the page it was showing
 * - root: to the tab's first page (the selected tab tapped again, back from a page opened directly)
 * - section: a page picked in Mere; it replaces whatever Mere was showing
 * - back: one page back in the tab
 */
export interface Intent {
  type: 'switch' | 'root' | 'section' | 'back';
  tab: TabId;
}

export interface NavEvent {
  action: 'PUSH' | 'REPLACE' | 'POP';
  key: string;
  path: string;
  intent?: Intent;
}

export type Command = { type: 'navigate'; to: string; replace: boolean; intent: Intent } | { type: 'scrollTop' };

const emptyStacks = (): Record<TabId, Entry[]> => ({ schedule: [], homework: [], assistant: [], more: [] });

/** A tab's stack starting over at this page: the tab's first page sits behind anything else, so back leads there. */
function seed(state: NavState, tab: TabId, ev: Pick<NavEvent, 'key' | 'path'>): NavState {
  const entry = { id: state.nextId, key: ev.key, path: ev.path };
  // A first page that is already there stays (and with it how far it was scrolled).
  const first = state.stacks[tab][0]?.path === rootOf(tab) ? state.stacks[tab][0] : { id: state.nextId + 1, key: '', path: rootOf(tab) };
  const stack = rootTabOf(pathnameOf(ev.path)) === tab ? [entry] : [first, entry];
  return { tab, stacks: { ...state.stacks, [tab]: stack }, nextId: state.nextId + 2 };
}

export function initNav(location: Pick<NavEvent, 'key' | 'path'>): NavState {
  return seed({ tab: START_TAB, stacks: emptyStacks(), nextId: 1 }, homeTabOf(pathnameOf(location.path)), location);
}

export function navReduce(state: NavState, ev: NavEvent): NavState {
  const withStack = (tab: TabId, stack: Entry[]): NavState => ({ ...state, tab, stacks: { ...state.stacks, [tab]: stack } });

  if (ev.action === 'POP') {
    // The browser's back/forward, or a page's own "Tilbage": a page we know lands where it was.
    // (The path is compared too: entries the router didn't create itself all share one key.)
    for (const tab of TABS) {
      const at = state.stacks[tab.id].findIndex((e) => e.key === ev.key && e.path === ev.path);
      if (at >= 0) return withStack(tab.id, state.stacks[tab.id].slice(0, at + 1));
    }
    // Otherwise the address was set from outside (a notification that opens its page): treated as a link.
  }

  const intent = ev.action === 'POP' ? undefined : ev.intent;
  if (intent?.type === 'switch') {
    const stack = state.stacks[intent.tab];
    const top = stack.at(-1);
    return top?.path === ev.path ? withStack(intent.tab, [...stack.slice(0, -1), { ...top, key: ev.key }]) : seed(state, intent.tab, ev);
  }
  if (intent?.type === 'back') {
    const stack = state.stacks[intent.tab];
    const previous = stack.at(-2);
    return previous?.path === ev.path ? withStack(intent.tab, [...stack.slice(0, -2), { ...previous, key: ev.key }]) : seed(state, intent.tab, ev);
  }
  if (intent) return seed(state, intent.tab, ev);

  const stack = state.stacks[state.tab];
  const top = stack.at(-1);
  // Replacing keeps the page's id: it is the same page with other parameters (another week, a filter, a redirect).
  const replaced = ev.action === 'REPLACE' && top ? { ...top, key: ev.key, path: ev.path } : null;

  // A tab's first page, from anywhere (a link on Overblik, "Tilbage" without history): that tab, from the top.
  const root = rootTabOf(pathnameOf(ev.path));
  if (root) return replaced && root === state.tab && stack.length === 1 ? withStack(root, [replaced]) : seed(state, root, ev);

  if (replaced) {
    // Replaced by the page right behind it (a redirect back to where the student already was): one page, not two in a row.
    const previous = stack.at(-2);
    if (previous?.path === ev.path) return withStack(state.tab, [...stack.slice(0, -2), { ...previous, key: ev.key }]);
    return withStack(state.tab, [...stack.slice(0, -1), replaced]);
  }
  return { ...withStack(state.tab, [...stack, { id: state.nextId, key: ev.key, path: ev.path }]), nextId: state.nextId + 1 };
}

export const currentEntry = (state: NavState): Entry | undefined => state.stacks[state.tab].at(-1);

/**
 * Where "back" leads, or null on a tab's first page. `split`: Mere shows its list
 * next to the page (wide screens), so the page beside the list is the first level.
 */
export function backTarget(state: NavState, split = false): string | null {
  const stack = state.stacks[state.tab];
  const root = rootOf(state.tab);
  if (split && state.tab === 'more' && stack.length <= (stack[0]?.path === root ? 2 : 1)) return null;
  if (stack.length > 1) return stack.at(-2)!.path;
  const only = stack[0];
  return only && rootTabOf(pathnameOf(only.path)) !== state.tab ? root : null;
}

/** The top bar's back button, the edge swipe and the system back button. */
export function goBack(state: NavState, split = false): Command | null {
  const to = backTarget(state, split);
  if (to == null) return null;
  const type = state.stacks[state.tab].length > 1 ? 'back' : 'root';
  return { type: 'navigate', to, replace: true, intent: { type, tab: state.tab } };
}

/** Android's system back: as goBack, and from another tab's first page to the start tab before it leaves the app. */
export function systemBack(state: NavState, split = false): Command | null {
  return goBack(state, split) ?? (state.tab === START_TAB ? null : selectTab(state, START_TAB));
}

/** A tab was tapped: switch to it where it was, or – already selected – go to its first page, or scroll that to the top. */
export function selectTab(state: NavState, tab: TabId): Command {
  const root = rootOf(tab);
  const stack = state.stacks[tab];
  if (tab !== state.tab) return { type: 'navigate', to: stack.at(-1)?.path ?? root, replace: true, intent: { type: 'switch', tab } };
  if (stack.length === 1 && stack[0].path === root) return { type: 'scrollTop' };
  return { type: 'navigate', to: root, replace: true, intent: { type: 'root', tab } };
}

/** A page picked from the Mere list. */
export function openSection(state: NavState, to: string): Command {
  // Next to the list (or from deeper in Mere) it takes the shown page's place rather than piling up behind "Tilbage".
  return { type: 'navigate', to, replace: state.tab === 'more' && state.stacks.more.length > 1, intent: { type: 'section', tab: 'more' } };
}

// ------------------------------------------------------------------ pages

/** [list page, one item] per first path segment; the top bar shows it until the page gives its own title. */
const TITLES: Record<string, [string, string?]> = {
  '': ['Overblik'],
  schedule: ['Skema'],
  assignments: ['Opgaver', 'Opgave'],
  homework: ['Lektier'],
  studyplan: ['Studieplan', 'Forløb'],
  descriptions: ['Undervisningsbeskrivelser'],
  books: ['Bøger', 'Bog'],
  documents: ['Dokumenter', 'Dokument'],
  profile: ['Profil'],
  sps: ['Profil'],
  studentcard: ['Profil'],
  messages: ['Beskeder'],
  grades: ['Karakterer'],
  absence: ['Fravær'],
  questionnaires: ['Spørgeskemaer', 'Spørgeskema'],
  lesson: ['Lektion', 'Lektion'],
  students: ['Elever', 'Elev'],
  teachers: ['Lærere', 'Lærer'],
  teams: ['Hold'],
  groups: ['Grupper', 'Gruppe'],
  rooms: ['Lokaler', 'Lokale'],
  chat: ['Assistent'],
  settings: ['Indstillinger'],
  wrapped: ['Lectio Wrapped'],
  more: ['Mere'],
  search: ['Søg'],
  notifications: ['Notifikationer'],
};

export function routeTitle(pathname: string): string {
  const [first = '', ...rest] = pathname.split('/').filter(Boolean);
  if (first === 'documents' && rest[0] === 'new') return 'Ny fil';
  if (first === 'documents' && rest[0] === 'folders') return rest[1] === 'new' ? 'Ny mappe' : 'Mappe';
  if (first === 'lesson' && rest[1] === 'feedback') return 'Elevfeedback';
  if (first === 'questionnaires' && rest[1] === 'results') return 'Resultater';
  const [list, item] = TITLES[first] ?? ['Lectiomizer'];
  return rest.length ? (item ?? list) : list;
}

/** Pages that fill the whole screen and bring their own way out: the bars are hidden. */
export const isFullScreen = (pathname: string) => pathname === '/wrapped' || pathname.startsWith('/books/read/');

/** The page the app opens on: Skema, unless the student chose a start page (Indstillinger → Udseende). */
export function startRoute(startPage: string | undefined): string {
  const routes: Record<string, string> = { home: '/', schedule: '/schedule', assignments: '/assignments', homework: '/homework', messages: '/messages' };
  return routes[startPage ?? ''] ?? rootOf(START_TAB);
}
