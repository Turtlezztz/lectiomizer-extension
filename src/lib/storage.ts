// Small typed wrapper over extension storage, with localStorage in fixture/dev mode.
// The phone app has neither extension storage nor room in localStorage (which the
// system may also empty): its start-up installs a backend (src/mobile/storage.ts).
import { isLiveMobile, isMobile } from './platform';
import { mobileExt } from './mobile-ext';

const ext: any = (globalThis as any).browser ?? (globalThis as any).chrome;
const hasExt = !!ext?.storage?.local && !!ext?.runtime?.id;

/** Where values live in the phone app. Values are JSON, as in extension storage. */
export interface StorageBackend {
  /** undefined when nothing is stored under the key. */
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(keys: string[]): Promise<void>;
  keys(): Promise<string[]>;
  /** After every change made through the backend; `value` is undefined when the key was removed. */
  onChange(listener: (key: string, value: unknown) => void): () => void;
}

let backend: StorageBackend | null = null;
export const setStorageBackend = (b: StorageBackend) => {
  backend = b;
};

export async function getItem<T>(key: string, fallback: T): Promise<T> {
  if (hasExt) {
    const res = await ext.storage.local.get(key);
    return (res?.[key] ?? fallback) as T;
  }
  if (backend) return ((await backend.get(key)) ?? fallback) as T;
  try {
    const raw = localStorage.getItem(`lx:${key}`);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

const localListeners = new Map<string, Set<(value: unknown) => void>>();

export async function setItem<T>(key: string, value: T): Promise<void> {
  if (hasExt) return ext.storage.local.set({ [key]: value });
  if (backend) return backend.set(key, value);
  try {
    localStorage.setItem(`lx:${key}`, JSON.stringify(value));
  } catch {}
  queueMicrotask(() => {
    localListeners.get(key)?.forEach((cb) => cb(value));
  });
}

export function onItemChange<T>(key: string, cb: (value: T) => void): () => void {
  if (!hasExt && backend) return backend.onChange((changed, value) => changed === key && cb(value as T));
  if (!hasExt) {
    let set = localListeners.get(key);
    if (!set) localListeners.set(key, (set = new Set()));
    const fn = cb as (value: unknown) => void;
    set.add(fn);
    return () => {
      set!.delete(fn);
    };
  }
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && key in changes) cb(changes[key].newValue as T);
  };
  ext.storage.onChanged.addListener(listener);
  return () => ext.storage.onChanged.removeListener(listener);
}

/** Forget stored values. */
export async function removeItems(keys: string[]): Promise<void> {
  if (!keys.length) return;
  if (hasExt) return ext.storage.local.remove(keys);
  if (backend) return backend.remove(keys);
  try {
    for (const k of keys) localStorage.removeItem(`lx:${k}`);
  } catch {}
}

/** Every stored key that starts with `prefix`. */
export async function itemKeys(prefix = ''): Promise<string[]> {
  if (hasExt) return Object.keys(await ext.storage.local.get(null)).filter((k) => k.startsWith(prefix));
  if (backend) return (await backend.keys()).filter((k) => k.startsWith(prefix));
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(`lx:${prefix}`)) out.push(k.slice(3));
    }
  } catch {}
  return out;
}

/**
 * A real install with the platform behind it: the extension, or the phone app against
 * the real Lectio. False in the dev harnesses, which show a demo school and demo
 * notifications instead. (What the phone app can't do is in platform.ts's `can`.)
 */
export const isExtension = hasExt || isLiveMobile;

/**
 * The extension API. In the phone app: the parts of it shared code uses (permissions,
 * runtime.sendMessage, storage), answered by the app itself – see mobile-ext.ts.
 */
export const extApi = isMobile && !hasExt ? mobileExt({ getItem, setItem, removeItems, itemKeys, subscribe: (listener) => backend?.onChange(listener) ?? (() => {}) }) : ext;
