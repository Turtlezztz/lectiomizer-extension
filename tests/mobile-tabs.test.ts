import { describe, expect, it } from 'vitest';
import {
  backTarget, currentEntry, goBack, homeTabOf, initNav, isFullScreen, navReduce, openSection, rootTabOf, routeTitle, selectTab, startRoute, systemBack,
  type Command, type NavEvent, type NavState,
} from '@/app/mobile/tabs';

/** A session against the model: every navigation gets a fresh key, as the router gives it. */
function session(start: string) {
  let n = 0;
  let state: NavState = initNav({ key: 'default', path: start });
  const event = (action: NavEvent['action'], path: string, intent?: NavEvent['intent'], key = `k${++n}`) => {
    state = navReduce(state, { action, key, path, intent });
    return key;
  };
  const run = (command: Command | null) => {
    if (command?.type !== 'navigate') return command?.type ?? null;
    event(command.replace ? 'REPLACE' : 'PUSH', command.to, command.intent);
    return command.to;
  };
  return {
    get state() {
      return state;
    },
    get tab() {
      return state.tab;
    },
    get path() {
      return currentEntry(state)?.path;
    },
    get pageId() {
      return currentEntry(state)?.id;
    },
    push: (path: string) => event('PUSH', path),
    replace: (path: string) => event('REPLACE', path),
    pop: (key: string, path: string) => event('POP', path, undefined, key),
    tap: (tab: NavState['tab']) => run(selectTab(state, tab)),
    back: (split = false) => run(goBack(state, split)),
    systemBack: () => run(systemBack(state)),
    pick: (to: string) => run(openSection(state, to)),
  };
}

describe('which tab a page belongs to', () => {
  it('knows the tabs’ own pages', () => {
    expect(rootTabOf('/schedule')).toBe('schedule');
    expect(rootTabOf('/homework')).toBe('homework');
    expect(rootTabOf('/chat')).toBe('assistant');
    expect(rootTabOf('/chat/abc')).toBe('assistant');
    expect(rootTabOf('/more')).toBe('more');
    expect(rootTabOf('/grades')).toBeNull();
    expect(rootTabOf('/')).toBeNull();
  });

  it('places a page opened directly: lessons under Skema, the rest under Mere', () => {
    expect(homeTabOf('/lesson/5')).toBe('schedule');
    expect(homeTabOf('/lesson/5/feedback')).toBe('schedule');
    expect(homeTabOf('/grades')).toBe('more');
    expect(homeTabOf('/')).toBe('more');
    expect(homeTabOf('/chat/abc')).toBe('assistant');
  });

  it('keeps a page under the tab it was opened from', () => {
    const s = session('/schedule');
    s.push('/lesson/101');
    expect(s.tab).toBe('schedule');
    s.push('/teachers/7');
    expect(s.tab).toBe('schedule');

    s.tap('homework');
    s.push('/lesson/101');
    expect(s.tab).toBe('homework');

    s.tap('more');
    s.push('/assignments');
    s.push('/assignments/9');
    expect(s.tab).toBe('more');
  });

  it('follows a link to another tab’s first page', () => {
    const s = session('/schedule');
    s.tap('more');
    s.push('/');
    s.push('/schedule?week=422026'); // "Se skema" on Overblik
    expect(s.tab).toBe('schedule');
    expect(backTarget(s.state)).toBeNull();
    s.tap('more');
    expect(s.path).toBe('/'); // Mere is still where it was
  });
});

describe('switching tabs', () => {
  it('returns to the page the tab was on', () => {
    const s = session('/schedule');
    s.push('/lesson/101');
    const lesson = s.pageId;
    expect(s.tap('homework')).toBe('/homework');
    expect(s.tap('schedule')).toBe('/lesson/101');
    expect(s.tab).toBe('schedule');
    expect(s.pageId).toBe(lesson); // the same page, so its scroll position is restored
    expect(s.back()).toBe('/schedule');
  });

  it('opens a tab that hasn’t been visited on its first page', () => {
    const s = session('/schedule');
    expect(s.tap('assistant')).toBe('/chat');
    expect(s.tab).toBe('assistant');
    expect(backTarget(s.state)).toBeNull();
  });

  it('goes to the first page when the selected tab is tapped again, then scrolls to the top', () => {
    const s = session('/schedule');
    s.push('/lesson/101');
    s.push('/lesson/101/feedback');
    expect(s.tap('schedule')).toBe('/schedule');
    expect(backTarget(s.state)).toBeNull();
    expect(s.tap('schedule')).toBe('scrollTop');
  });

  it('takes another week or an open conversation back to the tab’s first page', () => {
    const s = session('/schedule');
    s.replace('/schedule?week=432026');
    expect(backTarget(s.state)).toBeNull(); // still the first level: no back button
    expect(s.tap('schedule')).toBe('/schedule');

    s.tap('assistant');
    s.replace('/chat/abc'); // the first message names the conversation
    s.push('/chat/def'); // another conversation from the list
    expect(backTarget(s.state)).toBeNull();
    expect(s.tap('assistant')).toBe('/chat');
  });

  it('keeps the page (and its scroll position) while only its parameters change', () => {
    const s = session('/schedule');
    const id = s.pageId;
    s.replace('/schedule?week=432026');
    expect(s.pageId).toBe(id);
    s.push('/rooms');
    const rooms = s.pageId;
    s.replace('/rooms?q=b2');
    expect(s.pageId).toBe(rooms);
    expect(s.back()).toBe('/schedule?week=432026');
  });
});

describe('back', () => {
  it('walks back through the tab, not through the other tabs', () => {
    const s = session('/schedule');
    s.push('/lesson/101');
    s.tap('homework');
    s.push('/lesson/202');
    s.tap('schedule');
    s.push('/teachers/7');
    expect(s.back()).toBe('/lesson/101');
    expect(s.back()).toBe('/schedule');
    expect(s.back()).toBeNull();
    s.tap('homework');
    expect(s.path).toBe('/lesson/202');
    expect(s.back()).toBe('/homework');
  });

  it('leads to the tab’s first page from a page opened directly', () => {
    const lesson = session('/lesson/101');
    expect(lesson.tab).toBe('schedule');
    expect(lesson.back()).toBe('/schedule');
    expect(lesson.back()).toBeNull();

    const grades = session('/grades');
    expect(grades.tab).toBe('more');
    expect(grades.back()).toBe('/more');
  });

  it('follows a page’s own "Tilbage" (history back) to the page it lands on', () => {
    const s = session('/schedule');
    const first = 'default';
    s.push('/lesson/101');
    s.push('/teachers/7');
    s.pop(first, '/schedule');
    expect(s.tab).toBe('schedule');
    expect(s.path).toBe('/schedule');
    expect(backTarget(s.state)).toBeNull();
  });

  it('treats an address set from outside as a link', () => {
    const s = session('/schedule');
    s.tap('homework');
    s.pop('default', '/lesson/303'); // a notification opens its lesson; such entries share the first page's key
    expect(s.tab).toBe('homework');
    expect(s.back()).toBe('/homework');
    s.pop('default', '/more');
    expect(s.tab).toBe('more');
  });

  it('opens the notification list from a tapped notification, once', () => {
    const s = session('/schedule');
    s.pop('default', '/?notifications=1'); // what the notification sets the address to
    s.replace('/notifications'); // the shell shows the list instead
    expect(s.tab).toBe('schedule');
    expect(s.state.stacks.schedule.map((e) => e.path)).toEqual(['/schedule', '/notifications']);
    s.pop('default', '/?notifications=1'); // another one, with the list already open
    s.replace('/notifications');
    expect(s.state.stacks.schedule.map((e) => e.path)).toEqual(['/schedule', '/notifications']);
    expect(s.back()).toBe('/schedule');
  });

  it('lets Android’s back button return to Skema before leaving the app', () => {
    const s = session('/schedule');
    s.tap('more');
    s.push('/grades');
    expect(s.systemBack()).toBe('/more');
    expect(s.systemBack()).toBe('/schedule');
    expect(s.tab).toBe('schedule');
    expect(s.systemBack()).toBeNull();
  });
});

describe('Mere', () => {
  it('opens a picked page behind the menu', () => {
    const s = session('/schedule');
    s.tap('more');
    const menu = s.pageId;
    expect(s.pick('/grades')).toBe('/grades');
    expect(s.tab).toBe('more');
    expect(s.back()).toBe('/more');
    expect(s.pageId).toBe(menu); // the menu is where it was scrolled to
  });

  it('beside the menu (split), a picked page replaces the last one and is the first level', () => {
    const s = session('/schedule');
    s.tap('more');
    s.pick('/grades');
    s.pick('/absence');
    expect(s.state.stacks.more.map((e) => e.path)).toEqual(['/more', '/absence']);
    expect(backTarget(s.state, true)).toBeNull();
    expect(s.back(true)).toBeNull();
    s.push('/teachers/7');
    expect(s.back(true)).toBe('/absence');
    // Folded again, the same page has the menu behind it.
    expect(s.back()).toBe('/more');
  });

  it('a page picked from the menu while another tab is showing still lands in Mere', () => {
    const s = session('/more');
    s.tap('schedule');
    expect(openSection(s.state, '/grades')).toMatchObject({ to: '/grades', replace: false, intent: { type: 'section', tab: 'more' } });
  });
});

describe('pages', () => {
  it('gives every route a title for the top bar', () => {
    expect(routeTitle('/')).toBe('Overblik');
    expect(routeTitle('/schedule')).toBe('Skema');
    expect(routeTitle('/assignments')).toBe('Opgaver');
    expect(routeTitle('/assignments/12')).toBe('Opgave');
    expect(routeTitle('/lesson/5')).toBe('Lektion');
    expect(routeTitle('/lesson/5/feedback')).toBe('Elevfeedback');
    expect(routeTitle('/lesson/5/feedback/write')).toBe('Elevfeedback');
    expect(routeTitle('/documents/new')).toBe('Ny fil');
    expect(routeTitle('/documents/folders/new')).toBe('Ny mappe');
    expect(routeTitle('/documents/folders/8')).toBe('Mappe');
    expect(routeTitle('/documents/8')).toBe('Dokument');
    expect(routeTitle('/questionnaires/3/results')).toBe('Resultater');
    expect(routeTitle('/teachers/7')).toBe('Lærer');
    expect(routeTitle('/profile/sps')).toBe('Profil');
    expect(routeTitle('/chat/abc')).toBe('Assistent');
    expect(routeTitle('/more')).toBe('Mere');
    expect(routeTitle('/unknown')).toBe('Lectiomizer');
  });

  it('hides the bars on full-screen pages only', () => {
    expect(isFullScreen('/wrapped')).toBe(true);
    expect(isFullScreen('/books/read/systime')).toBe(true);
    expect(isFullScreen('/books')).toBe(false);
    expect(isFullScreen('/schedule')).toBe(false);
  });

  it('opens on Skema unless the student chose a start page', () => {
    expect(startRoute(undefined)).toBe('/schedule');
    expect(startRoute('schedule')).toBe('/schedule');
    expect(startRoute('home')).toBe('/');
    expect(startRoute('homework')).toBe('/homework');
    expect(startRoute('messages')).toBe('/messages');
    expect(startRoute('nonsense')).toBe('/schedule');
  });
});
