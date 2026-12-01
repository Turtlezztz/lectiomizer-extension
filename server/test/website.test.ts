import { describe, expect, it } from 'vitest';
import { createWorker, HSTS } from '../src/worker.ts';
import { CLIENT_KEY, fakeD1, PEPPER } from './helpers.ts';

const site = { fetch: async (req: Request) => new Response(`page ${new URL(req.url).pathname}`, { headers: { 'Content-Type': 'text/html' } }) };
const env = { DB: fakeD1(), PEPPER, CLIENT_KEY, ASSETS: site };
const get = (url: string, init?: RequestInit) => createWorker().fetch(new Request(url, init), env);

describe('website and https', () => {
  it('sends plain http to https, website and API alike', async () => {
    for (const path of ['/', '/style.css?x=1', '/v1/stats']) {
      const res = await get(`http://lectiomizer.turtlezz.dk${path}`);
      expect(res.status).toBe(301);
      expect(res.headers.get('location')).toBe(`https://lectiomizer.turtlezz.dk${path}`);
    }
    expect((await get('http://lectiomizer.turtlezz.dk/v1/install', { method: 'POST' })).status).toBe(301);
  });

  it('serves the website over https with HSTS', async () => {
    const res = await get('https://lectiomizer.turtlezz.dk/');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('page /');
    expect(res.headers.get('strict-transport-security')).toBe(HSTS);
    expect(res.headers.get('content-type')).toBe('text/html');
  });

  it('keeps /v1/ for the API', async () => {
    const res = await get('https://lectiomizer.turtlezz.dk/v1/stats');
    expect(await res.json()).toEqual({ installs: 0 });
  });
});
