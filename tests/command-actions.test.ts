// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useRoutes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { Shell } from '@/app/Shell';
import { searchItems } from '@/app/CommandPalette';
import MessagesPage from '@/features/messages/MessagesPage';
import AssignmentsPage from '@/features/assignments/AssignmentsPage';
import SchedulePage from '@/features/schedule/SchedulePage';
import ChatPage from '@/features/chat/ChatPage';
import { ACCOUNT_DEFAULTS } from '@/lib/agent/account';
import { parseDocument } from '@/lib/lectio/client';
import { composePanel } from '../legacy/demo/views-fixtures.mjs';

vi.mock('@/lib/settings', () => ({ useSettings: () => ({ settings: { school: { id: '123' }, theme: 'system' } }) }));
vi.mock('@/app/YearSwitcher', () => ({ YearSelect: () => null, PastTermBanner: () => null }));
vi.mock('@/app/Tour', () => ({ Tour: () => null }));
vi.mock('@/features/whatsnew/WhatsNew', () => ({ WhatsNew: () => null }));
vi.mock('@/features/rate/RatePrompt', () => ({ RatePrompt: () => null }));
vi.mock('@/lib/lectio/query', async (original) => ({
  ...await original<object>(),
  useAccount: () => ({ isPending: true }),
  useLectioPage: (path: string) => path === 'OpgaverElev.aspx' ? { data: { data: { assignments: [], filters: [] } } } : { isPending: true },
}));
vi.mock('@/features/messages/data', async (original) => {
  const data = await original<typeof import('@/features/messages/data')>();
  return {
    ...data,
    useDirectory: () => ({ data: [] }),
    useCompose: () => {
      const url = 'https://www.lectio.dk/lectio/123/beskeder2.aspx?type=nybesked';
      const doc = parseDocument(composePanel(), url);
      return { data: { data: data.read(doc), doc, url }, dataUpdatedAt: Infinity };
    },
  };
});
vi.mock('@/features/schedule/week-lessons', () => ({ useWeekLessons: () => ({}) }));
vi.mock('@/features/chat/hooks', () => ({
  useChatAccount: () => ({ ...ACCOUNT_DEFAULTS, connected: true, planEnabled: true, models: [{ slug: 'test', name: 'Test' }], modelsAt: Date.now() }),
  useConversations: () => [],
}));

let root: Root;
let el: HTMLElement;
function Pages() {
  const location = useLocation();
  const page = useRoutes([
    { path: '/messages/:id?', element: h(MessagesPage) },
    { path: '/assignments', element: h(AssignmentsPage) },
    { path: '/schedule', element: h(SchedulePage) },
    { path: '/chat/:id?', element: h(ChatPage) },
    { path: '/', element: h('div') },
  ]);
  return h(Shell, null, h('output', null, location.pathname + location.search), page);
}

async function mount(path: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  await act(async () => root.render(h(QueryClientProvider, { client: new QueryClient() },
    h(MemoryRouter, { initialEntries: [path] }, h(Pages)))));
}

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const input = () => document.querySelector<HTMLInputElement>('input[aria-controls="command-palette-list"]')!;
const selected = () => document.getElementById(input().getAttribute('aria-activedescendant')!)!;
async function search(value = '', mac = false) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: !mac, metaKey: mac, cancelable: true }));
  });
  expect(input().getAttribute('role')).toBe('combobox');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function press(key: string) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  await act(async () => { document.activeElement!.dispatchEvent(event); });
  return event;
}

it('Ctrl+K → ny besked opens the actual composer in the current folder with focus on the recipient', async () => {
  await mount('/messages?mappe=-80');
  await search(' NY BESKED ');
  expect(selected().textContent).toBe('Ny besked');
  expect(selected().getAttribute('aria-selected')).toBe('true');
  await press('Enter');
  expect(input()).toBeFalsy();
  expect(el.querySelector('output')?.textContent).toBe('/messages/new?mappe=-80');
  expect(document.activeElement?.id).toBe('msg-compose-to');
  await search('ny besked');
  expect(document.querySelector('[role="listbox"]')?.textContent).toBe('Ingen resultater');
});

it('removes page actions on navigation and keeps page and phone search working', async () => {
  await mount('/messages');
  await search();
  expect(selected().textContent).toBe('Ny besked');
  await press('ArrowDown');
  expect(selected().textContent).toBe('Overblik');
  await press('Enter');
  await search('ny besked', true);
  expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  expect(searchItems(new QueryClient(), vi.fn(), 'ny besked')).toEqual([]);
});

it('keeps focus in the search field on Tab so arrows navigate results and page shortcuts stay idle', async () => {
  await mount('/schedule?week=412026');
  await search();
  // jsdom does not move focus on Tab. Radix prevents it when the input is the only tab stop.
  expect((await press('Tab')).defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(input());
  const first = selected();
  await press('ArrowDown');
  expect(selected()).not.toBe(first);
  await press('ArrowUp');
  expect(selected()).toBe(first);
  await press('ArrowRight');
  await press('1');
  expect(el.querySelector('output')?.textContent).toBe('/schedule?week=412026');
});

it('updates the assignment actions after a filter change without leaving the page', async () => {
  await mount('/assignments');
  await search('manglende');
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  selected().dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  await act(async () => selected().click());
  await search('vis alle opgaver');
  expect(selected().textContent).toBe('Vis alle opgaver');
  await press('Enter');
  await search('vis alle opgaver');
  expect(input().hasAttribute('aria-activedescendant')).toBe(false);
});

it('starts a new assistant conversation and moves focus to the composer', async () => {
  await mount('/chat/old');
  await search('ny samtale');
  await press('Enter');
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  expect(el.querySelector('output')?.textContent).toBe('/chat');
  expect(document.activeElement).toBe(el.querySelector('textarea'));
});

it('uses the latest schedule week for navigation and a new private appointment', async () => {
  await mount('/schedule?week=412026');
  for (const week of ['422026', '432026']) {
    await search('næste uge');
    await press('Enter');
    expect(el.querySelector('output')?.textContent).toBe('/schedule?week=' + week);
  }
  await search('ny privat aftale');
  await press('Enter');
  expect(el.querySelector('output')?.textContent).toBe('/schedule?week=432026&aftale=ny');
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Ny privat aftale');
});
