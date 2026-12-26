// @vitest-environment jsdom
// "Vis alle skoleår" on Aktiviteter is a postback. A plain reload may answer in Lectio's default mode
// (no saved page shows whether Lectio remembers it), so the chosen one is asked for again.
import { expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setTransport } from '@/lib/lectio/client';

const settings = { school: { id: '123', name: 'Demo' } };
vi.mock('@/lib/settings', async (original) => ({ ...(await original<object>()), useSettings: () => ({ settings, update: () => {} }) }));
const { useTeamActivities } = await import('@/features/teams/activities');
const { ActivitiesView } = await import('@/features/teams/ActivitiesView');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const FIELD = 's$m$Content$Content$actContentList$activityDisplayMode';
const page = (mode: string) => `<html><body><form id="aspnetForm"><a href="logout.aspx">Log ud</a><select name="${FIELD}">${['Current', 'All']
  .map((m) => `<option value="${m}"${m === mode ? ' selected="selected"' : ''}>${m}</option>`)
  .join('')}</select></form></body></html>`;

/** Lectio as a server that forgets the mode: every GET is "Current". `id` differs per test, as choices are kept per page. */
async function setup(id: string) {
  const requests: string[] = [];
  const server = { failPosts: false, holdGet: null as Promise<void> | null };
  setTransport({
    async request(url, init) {
      if (init?.method !== 'POST') {
        requests.push('GET');
        await server.holdGet;
        return { url, status: 200, html: page('Current') };
      }
      const mode = (init.body as URLSearchParams).get(FIELD)!;
      requests.push(`POST ${mode}`);
      return server.failPosts ? { url, status: 500, html: '' } : { url, status: 200, html: page(mode) };
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let hook!: ReturnType<typeof useTeamActivities>;
  const Probe = () => ((hook = useTeamActivities(id)), null);
  const el = document.createElement('div');
  await act(async () => createRoot(el).render(h(QueryClientProvider, { client }, h(MemoryRouter, null, h(Probe), h(ActivitiesView, { teamId: id, lectioHref: '' })))));
  const until = (check: () => void) => vi.waitFor(async () => {
    await act(async () => {});
    check();
  }, 10_000);
  await until(() => expect(hook.query.data?.data.mode).toBe('Current'));
  return {
    requests, server, until, el,
    mode: () => hook.query.data?.data.mode,
    failed: () => hook.switchError,
    choose: (mode: string) => act(async () => hook.setMode(mode)),
    reload: () => act(async () => void (await hook.query.refetch())),
    startReload: () => act(async () => void hook.query.refetch()),
  };
}

it('keeps the chosen mode when the page is fetched again', async () => {
  const t = await setup('1');
  await t.reload();
  expect(t.requests).toEqual(['GET', 'GET']); // nothing chosen yet: no extra request
  await t.choose('All');
  await t.until(() => expect(t.mode()).toBe('All'));
  await t.reload();
  expect(t.mode()).toBe('All');
  expect(t.requests).toEqual(['GET', 'GET', 'POST All', 'GET', 'POST All']);
  await t.choose('Current');
  await t.until(() => expect(t.mode()).toBe('Current'));
  await t.reload();
  expect(t.mode()).toBe('Current');
});

it('is not undone by a reload that was already on its way', async () => {
  const t = await setup('2');
  let release = () => {};
  t.server.holdGet = new Promise((resolve) => (release = resolve));
  await t.startReload();
  await t.choose('All');
  await t.until(() => expect(t.mode()).toBe('All'));
  release();
  await act(() => new Promise((r) => setTimeout(r, 400))); // long enough for the late page to be read
  expect(t.mode()).toBe('All');
});

it('forgets a choice Lectio did not accept', async () => {
  const t = await setup('3');
  t.server.failPosts = true;
  await t.choose('All');
  await t.until(() => expect(t.failed()).toBeTruthy());
  t.server.failPosts = false;
  await t.reload();
  expect(t.mode()).toBe('Current');
  expect(t.requests).toEqual(['GET', 'POST All', 'GET']);
});

it('keeps the list on screen when choosing the mode again fails', async () => {
  const t = await setup('4');
  await t.choose('All');
  await t.until(() => expect(t.mode()).toBe('All'));
  t.server.failPosts = true;
  await t.reload();
  await t.until(() => expect(t.el.querySelector('[role="alert"]')?.textContent).toContain('Listen kunne ikke opdateres'));
  expect(t.el.querySelector('select')?.value).toBe('All');
  t.server.failPosts = false;
  await act(async () => t.el.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
  await t.until(() => expect(t.el.querySelector('[role="alert"]')).toBeNull());
  expect(t.mode()).toBe('All');
});
