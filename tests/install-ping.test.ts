import { afterEach, describe, expect, it, vi } from 'vitest';

async function load(key = 'test-key') {
  vi.resetModules();
  vi.stubEnv('WXT_VOTES_KEY', key);
  return import('@/lib/install-ping');
}

afterEach(() => vi.unstubAllEnvs());

describe('install count', () => {
  it('sends one POST with no body and no credentials', async () => {
    const { countInstall } = await load();
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await countInstall({ dev: false, allowed: async () => true, send: send as never })).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://lectiomizer.turtlezz.dk/v1/install');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'X-Lectiomizer-Key': 'test-key' });
  });

  it('sends nothing in dev builds, without a key, or when Firefox data consent is off', async () => {
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    const { countInstall } = await load();
    expect(await countInstall({ dev: true, allowed: async () => true, send: send as never })).toBe(false);
    expect(await countInstall({ dev: false, allowed: async () => false, send: send as never })).toBe(false);
    const noKey = await load('');
    expect(await noKey.countInstall({ dev: false, allowed: async () => true, send: send as never })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    const { countInstall } = await load();
    expect(await countInstall({ dev: false, allowed: async () => true, send: (async () => { throw new TypeError('offline'); }) as never })).toBe(false);
  });

  it("treats a browser without data consent (Chrome) as allowed, and asks Firefox's", async () => {
    const { installCountAllowed } = await load();
    expect(await installCountAllowed({ permissions: { contains: async () => { throw new Error('unknown key'); } } })).toBe(true);
    const contains = vi.fn(async () => false);
    expect(await installCountAllowed({ permissions: { contains } })).toBe(false);
    expect(contains).toHaveBeenCalledWith({ data_collection: ['technicalAndInteraction'] });
  });
});
