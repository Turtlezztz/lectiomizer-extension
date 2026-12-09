import { beforeEach, describe, expect, it } from 'vitest';
import { GRANTS_KEY, covers, mobileExt, type ExtStore } from '@/lib/mobile-ext';
import { setPlatformHost, type PlatformHost } from '@/lib/platform';

/** storage.ts's functions over a plain map. */
function memoryStore() {
  const values = new Map<string, unknown>();
  const listeners = new Set<(key: string, value: unknown) => void>();
  const store: ExtStore = {
    getItem: async <T>(key: string, fallback: T) => (values.has(key) ? (values.get(key) as T) : fallback),
    setItem: async (key, value) => {
      values.set(key, value);
      listeners.forEach((l) => l(key, value));
    },
    removeItems: async (keys) => {
      for (const key of keys) {
        values.delete(key);
        listeners.forEach((l) => l(key, undefined));
      }
    },
    itemKeys: async (prefix = '') => [...values.keys()].filter((k) => k.startsWith(prefix)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { values, store };
}

describe('covers', () => {
  it('matches a pattern with itself and a wildcard host with its subdomains', () => {
    expect(covers('https://ibog.dk/*', 'https://ibog.dk/*')).toBe(true);
    expect(covers('https://*.systime.dk/*', 'https://bog.systime.dk/*')).toBe(true);
    expect(covers('https://*.systime.dk/*', 'https://systime.dk/*')).toBe(true);
    expect(covers('https://*.systime.dk/*', 'https://*.systime.dk/*')).toBe(true);
  });

  it('does not match another site, a lookalike or another scheme', () => {
    expect(covers('https://*.systime.dk/*', 'https://gyldendal.dk/*')).toBe(false);
    expect(covers('https://*.systime.dk/*', 'https://notsystime.dk/*')).toBe(false);
    expect(covers('https://api.openai.com/*', 'https://auth.openai.com/*')).toBe(false);
    expect(covers('https://ibog.dk/*', 'http://ibog.dk/*')).toBe(false);
  });
});

describe('the phone app\'s stand-in for the extension API', () => {
  let memory: ReturnType<typeof memoryStore>;
  let ext: ReturnType<typeof mobileExt>;
  beforeEach(() => {
    memory = memoryStore();
    ext = mobileExt(memory.store);
  });

  it('has contacted no host until the student has said yes to it', async () => {
    const origins = ['https://lectiomizer.turtlezz.dk/*'];
    expect(await ext.permissions.contains({ origins })).toBe(false);
    expect(await ext.permissions.request({ origins })).toBe(true);
    expect(await ext.permissions.contains({ origins })).toBe(true);
    expect(memory.values.get(GRANTS_KEY)).toEqual(origins);
  });

  it('needs every asked host, and remembers each only once', async () => {
    await ext.permissions.request({ origins: ['https://ibog.dk/*', 'https://*.systime.dk/*'] });
    await ext.permissions.request({ origins: ['https://ibog.dk/*', 'https://bog.systime.dk/*'] });
    expect(memory.values.get(GRANTS_KEY)).toEqual(['https://ibog.dk/*', 'https://*.systime.dk/*']);
    expect(await ext.permissions.contains({ origins: ['https://ibog.dk/*', 'https://bog.systime.dk/*'] })).toBe(true);
    expect(await ext.permissions.contains({ origins: ['https://ibog.dk/*', 'https://www.studienet.dk/*'] })).toBe(false);
  });

  it('answers a data consent on its own with yes, like Chrome', async () => {
    expect(await ext.permissions.contains({ data_collection: ['websiteContent'] } as { origins?: string[] })).toBe(true);
  });

  it('forgets a host again', async () => {
    await ext.permissions.request({ origins: ['https://ibog.dk/*'] });
    await ext.permissions.remove({ origins: ['https://ibog.dk/*'] });
    expect(await ext.permissions.contains({ origins: ['https://ibog.dk/*'] })).toBe(false);
  });

  it('reads and writes storage.local in the extension\'s shapes', async () => {
    await ext.storage.local.set({ a: 1, b: { c: 2 } });
    expect(await ext.storage.local.get('a')).toEqual({ a: 1 });
    expect(await ext.storage.local.get('missing')).toEqual({});
    expect(await ext.storage.local.get(['a', 'b', 'missing'])).toEqual({ a: 1, b: { c: 2 } });
    expect(await ext.storage.local.get({ a: 0, missing: 'default' })).toEqual({ a: 1, missing: 'default' });
    expect(await ext.storage.local.get(null)).toEqual({ a: 1, b: { c: 2 } });
    await ext.storage.local.remove('a');
    expect(await ext.storage.local.get(null)).toEqual({ b: { c: 2 } });
  });

  it('keeps storage.session in memory only', async () => {
    await ext.storage.session.set({ token: 'abc' });
    expect(await ext.storage.session.get('token')).toEqual({ token: 'abc' });
    expect(memory.values.size).toBe(0);
    await ext.storage.session.remove(['token']);
    expect(await ext.storage.session.get('token')).toEqual({});
  });

  it('tells storage.onChanged listeners about changes until they are removed', async () => {
    const seen: unknown[] = [];
    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => seen.push([changes, area]);
    ext.storage.onChanged.addListener(listener);
    await ext.storage.local.set({ a: 1 });
    ext.storage.onChanged.removeListener(listener);
    await ext.storage.local.set({ a: 2 });
    expect(seen).toEqual([[{ a: { newValue: 1 } }, 'local']]);
  });

  it('sends messages to the app\'s own service', async () => {
    expect(await ext.runtime.sendMessage({ type: 'check-now' })).toMatchObject({ ok: false });
    const sent: unknown[] = [];
    setPlatformHost({ send: async (message) => (sent.push(message), { ok: true }) } as PlatformHost);
    expect(await ext.runtime.sendMessage({ type: 'check-now' })).toEqual({ ok: true });
    expect(sent).toEqual([{ type: 'check-now' }]);
  });

  it('has an id that is not a browser store\'s and a version', () => {
    expect(ext.runtime.id).toBe('dk.lectiomizer.app');
    expect(ext.runtime.getManifest().version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
