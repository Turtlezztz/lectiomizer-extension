// @vitest-environment jsdom
// Regression: ← / → on a lesson asks Lectio for the next one. Opening another lesson while it answers
// must win: the late answer may only be cached, not navigated to.
import { expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { setTransport } from '@/lib/lectio/client';

const settings = { school: { id: '123', name: 'Demo' } };
vi.mock('@/lib/settings', async (original) => ({ ...(await original<object>()), useSettings: () => ({ settings, update: () => {} }) }));
const { default: LessonPage } = await import('@/features/lesson/LessonPage');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const base = 'https://www.lectio.dk/lectio/123/';
const url = (absid: string) => `${base}aktivitet/aktivitetforside2.aspx?absid=${absid}`;
const page = (absid: string) => `<html><body><form id="aspnetForm" action="${url(absid)}"><a href="logout.aspx">Log ud</a><div id="contenttable">
  <div id="x_tocAndToolbar_actHeader"><a class="s2skemabrik" href="${url(absid)}" data-tooltip="Lektion ${absid}&#10;15/12-2026 13:20 til 14:20&#10;Hold: 3a Ma"></a></div>
  <div id="x_entityNavDiv"><a href="javascript:__doPostBack('next','')" title="Næste"><span class="ls-fonticon">keyboard_arrow_right</span></a></div>
  <div id="x_tocAndToolbar_inlineHomeworkDiv">Intet</div></div></form></body></html>`;

async function setup() {
  let answer = () => {};
  setTransport({
    async request(target, init) {
      if (init?.method === 'POST') {
        await new Promise<void>((resolve) => (answer = resolve));
        return { url: url('3'), status: 200, html: page('3') };
      }
      const absid = new URL(target).searchParams.get('absid');
      return { url: target, status: absid ? 200 : 404, html: absid ? page(absid) : '' };
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const router = createMemoryRouter([{ path: '/lesson/:id', element: h(LessonPage) }], { initialEntries: ['/lesson/2'] });
  const el = document.body.appendChild(document.createElement('div'));
  await act(async () => createRoot(el).render(h(QueryClientProvider, { client }, h(RouterProvider, { router }))));
  const shows = (title: string) => vi.waitFor(async () => {
    await act(async () => {});
    expect(el.querySelector('h1')?.textContent).toBe(title);
  }, 10_000);
  const go = (id: string) => act(() => router.navigate(`/lesson/${id}`));
  const next = () => act(async () => el.querySelector<HTMLButtonElement>('button[aria-label="Næste"]')!.click());
  const respond = async () => {
    await act(async () => answer());
    // The answer has been handled once it is in the cache.
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(client.getQueryCache().getAll().some((q) => String(q.queryKey[1]).includes('absid=3'))).toBe(true);
    }, 10_000);
    await act(() => new Promise((r) => setTimeout(r, 20)));
  };
  await shows('Lektion 2');
  return { router, shows, go, next, respond };
}

it('follows the arrow to the lesson Lectio answers with', async () => {
  const t = await setup();
  await t.next();
  await t.respond();
  expect(t.router.state.location.pathname).toBe('/lesson/3');
  await t.shows('Lektion 3');
});

it('stays on a cached lesson opened before the arrow answers', async () => {
  const t = await setup();
  await t.go('1');
  await t.shows('Lektion 1');
  await t.go('2');
  await t.shows('Lektion 2');
  await t.next();
  await t.go('1');
  await t.respond();
  expect(t.router.state.location.pathname).toBe('/lesson/1');
  await t.shows('Lektion 1');
});
