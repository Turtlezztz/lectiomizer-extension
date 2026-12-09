// The handful of extension APIs shared code calls directly (extApi.permissions,
// extApi.runtime.sendMessage, storage.local in session.ts and api-key.ts …), answered
// by the phone app itself. storage.ts hands this out as `extApi` in the mobile build,
// so those callers need no branch of their own. No Capacitor here: storage and the
// background's work arrive through storage.ts's backend and the platform host.
import { platformHost } from './platform';

export interface ExtStore {
  getItem<T>(key: string, fallback: T): Promise<T>;
  setItem<T>(key: string, value: T): Promise<void>;
  removeItems(keys: string[]): Promise<void>;
  itemKeys(prefix?: string): Promise<string[]>;
  /** Every change to stored values; `value` is undefined when the key was removed. */
  subscribe(listener: (key: string, value: unknown) => void): () => void;
}

/** Host patterns ("https://*.systime.dk/*") the student has said yes to. */
export const GRANTS_KEY = 'grantedHosts';

const NOTHING = Symbol('nothing');

/** Whether a granted match pattern covers the asked one ("https://*.systime.dk/*" covers "https://bog.systime.dk/*"). */
export function covers(granted: string, asked: string): boolean {
  if (granted === asked || granted === '<all_urls>') return true;
  const parse = (pattern: string) => /^(\*|https?):\/\/([^/]+)\//.exec(pattern);
  const g = parse(granted);
  const a = parse(asked);
  if (!g || !a || (g[1] !== '*' && g[1] !== a[1])) return false;
  const host = a[2].replace(/^\*\./, '');
  if (g[2] === '*') return true;
  if (g[2].startsWith('*.')) return host === g[2].slice(2) || host.endsWith(g[2].slice(1));
  return g[2] === a[2];
}

type Query = null | undefined | string | string[] | Record<string, unknown>;

/** storage.local / storage.session: the same get/set/remove shapes as the extension API. */
function area(read: (key: string) => Promise<unknown>, write: (key: string, value: unknown) => Promise<void>, remove: (keys: string[]) => Promise<void>, keys: () => Promise<string[]>) {
  return {
    async get(query?: Query): Promise<Record<string, unknown>> {
      const defaults = query && typeof query === 'object' && !Array.isArray(query) ? query : {};
      const wanted = query == null ? await keys() : typeof query === 'string' ? [query] : Array.isArray(query) ? query : Object.keys(query);
      const out: Record<string, unknown> = {};
      for (const key of wanted) {
        const value = await read(key);
        if (value !== NOTHING) out[key] = value;
        else if (key in defaults) out[key] = defaults[key];
      }
      return out;
    },
    async set(items: Record<string, unknown>): Promise<void> {
      for (const [key, value] of Object.entries(items)) await write(key, value);
    },
    async remove(which: string | string[]): Promise<void> {
      await remove(typeof which === 'string' ? [which] : which);
    },
  };
}

export function mobileExt(store: ExtStore) {
  // storage.session in the extension is memory that ends with the browser; here, with the app.
  const session = new Map<string, unknown>();
  const listeners = new Map<Function, () => void>();

  const granted = () => store.getItem<string[]>(GRANTS_KEY, []);

  return {
    runtime: {
      id: 'dk.lectiomizer.app',
      getManifest: () => ({ version: String(import.meta.env.VITE_APP_VERSION || '0.0.0') }),
      getURL: (path = '') => new URL(String(path).replace(/^\//, ''), document.baseURI).href,
      /** There is no background script: the app's own service answers (src/mobile/service.ts). */
      sendMessage: (message: Record<string, unknown>): Promise<unknown> =>
        platformHost()?.send(message) ?? Promise.resolve({ ok: false, message: 'Virker kun i appen på en telefon.' }),
    },
    storage: {
      local: area(
        (key) => store.getItem<unknown>(key, NOTHING),
        (key, value) => store.setItem(key, value),
        (keys) => store.removeItems(keys),
        () => store.itemKeys(),
      ),
      session: area(
        async (key) => (session.has(key) ? session.get(key) : NOTHING),
        async (key, value) => void session.set(key, value),
        async (keys) => keys.forEach((key) => session.delete(key)),
        async () => [...session.keys()],
      ),
      onChanged: {
        addListener(listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void) {
          listeners.set(listener, store.subscribe((key, value) => listener({ [key]: { newValue: value } }, 'local')));
        },
        removeListener(listener: Function) {
          listeners.get(listener)?.();
          listeners.delete(listener);
        },
      },
    },
    // A phone has no host permissions, and native HTTP has no CORS to lift, so a request
    // never fails. But in the extension the permission prompt is also where the student
    // agrees to a host being contacted (ratings, studienet, iBøger, the assistant), and
    // `request` is called from the click where they do. So the answer is remembered, and
    // `contains` is only true for hosts they have said yes to: nothing is sent before that.
    permissions: {
      async request({ origins = [] }: { origins?: string[] } = {}): Promise<boolean> {
        const before = await granted();
        const added = origins.filter((origin) => !before.some((g) => covers(g, origin)));
        if (added.length) await store.setItem(GRANTS_KEY, [...before, ...added]);
        return true;
      },
      /** Without origins (Firefox's data consent on its own) there is nothing to have asked for. */
      async contains({ origins = [] }: { origins?: string[] } = {}): Promise<boolean> {
        if (!origins.length) return true;
        const list = await granted();
        return origins.every((origin) => list.some((g) => covers(g, origin)));
      },
      async remove({ origins = [] }: { origins?: string[] } = {}): Promise<boolean> {
        const before = await granted();
        const left = before.filter((g) => !origins.includes(g));
        if (left.length !== before.length) await store.setItem(GRANTS_KEY, left);
        return true;
      },
    },
  };
}
