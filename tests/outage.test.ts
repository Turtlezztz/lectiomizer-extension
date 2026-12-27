// @vitest-environment jsdom
// Lectio answering 503: the banner says Lectio is down and how old the data is, instead of "Lectio svarede 503".
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { LectioHttpError, setTransport } from '@/lib/lectio/client';

const settings = { school: { id: '123', name: 'Demo' } };
vi.mock('@/lib/settings', async (original) => ({ ...(await original<object>()), useSettings: () => ({ settings, update: () => {} }) }));
const { queryClient, useLectioPage } = await import('@/lib/lectio/query');
const { OfflineBanner } = await import('@/app/OfflineBanner');
const { ErrorState } = await import('@/components/ui/states');

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const base = 'https://www.lectio.dk/lectio/123/';
const read = (doc: Document) => doc.querySelector('#p')?.textContent ?? '';
const server = { status: 200, text: 'Hej', requests: [] as string[] };
let root: Root;
let el: HTMLElement;

function Page({ path }: { path: string }) {
  const q = useLectioPage(path, read, { retry: false });
  return q.isPending ? 'Henter' : q.error ? h(ErrorState, { error: q.error }) : h('p', null, `Side: ${q.data.data}`);
}
const show = (path: string) => act(async () => root.render(h(QueryClientProvider, { client: queryClient }, h(OfflineBanner), h(Page, { path }))));
const settle = (ms = 500) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const banner = () => el.querySelector('[role="status"]')?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 24, 10, 15) });
  localStorage.clear();
  queryClient.clear();
  Object.assign(server, { status: 200, text: 'Hej', requests: [] });
  setTransport({
    async request(url) {
      server.requests.push(url.replace(base, ''));
      return { url, status: server.status, html: `<html><body><a href="logout.aspx">Log ud</a><p id="p">${server.text}</p></body></html>` };
    },
  });
  el = document.createElement('div');
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

it('keeps a page that was loaded earlier, says when it is from, and replaces it when Lectio is back', async () => {
  await show('beskeder2.aspx'); // not a page kept in storage
  await settle();
  expect(el.textContent).toBe('Side: Hej');

  server.status = 503;
  await settle(20 * 60_000);
  await act(async () => void queryClient.invalidateQueries());
  await settle();
  expect(banner()).toContain('Lectio er nede lige nu. Data er fra i dag kl. 10:15.');
  expect(el.textContent).toContain('Side: Hej');

  // Still down: the time stays that of the data, not of the last try.
  await act(async () => void queryClient.invalidateQueries());
  await settle(60_000);
  expect(banner()).toContain('kl. 10:15.');

  Object.assign(server, { status: 200, text: 'Nyt' });
  await settle(31_000);
  expect(el.textContent).toBe('Side: Nyt');
});

it('shows the saved copy after a restart', async () => {
  await show('OpgaverElev.aspx');
  await settle();
  queryClient.clear();
  await act(async () => root.unmount());
  root = createRoot(el);
  server.status = 503;
  await show('OpgaverElev.aspx');
  await settle();
  expect(banner()).toContain('Lectio er nede lige nu. Data er fra i dag kl. 10:15.');
  expect(el.textContent).toContain('Side: Hej');
});

it('says Lectio is down when there is nothing to show, asks once per 30 seconds, and recovers', async () => {
  server.status = 503;
  await show('beskeder2.aspx');
  await settle();
  expect(banner()).toBe('Lectio er nede lige nu. Siden kommer frem, når Lectio svarer igen.');
  expect(el.textContent).not.toContain('503');
  server.requests = [];
  await settle(30_000);
  expect(server.requests).toEqual(['forside.aspx']);
  expect(el.textContent).not.toContain('Henter');

  server.status = 200;
  await settle(31_000);
  expect(el.textContent).toBe('Side: Hej');
});

it('does not call a missing or broken page an outage', async () => {
  for (const status of [404, 500]) {
    server.status = status;
    await show(`beskeder2.aspx?n=${status}`);
    await settle();
    expect(banner()).toBeNull();
    expect(el.textContent).toContain(`Lectio svarede ${status}`);
  }
  expect(new LectioHttpError(503).message).toBe('Lectio er nede lige nu. Prøv igen om lidt.');
});
