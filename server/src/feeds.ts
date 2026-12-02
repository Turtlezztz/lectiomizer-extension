// Calendar subscription feeds (Proton, Apple, Outlook …): the extension uploads the
// student's schedule as an .ics file, and a calendar app fetches it from a secret
// link, GET /v1/feed/<token>.ics.
//
// The token only exists in the link. Both the row's id and its AES-GCM key are
// derived from it, so the database holds only ciphertext under a hash: without
// the link nobody, not even with the database, can read a feed or tell whose it
// is. The token passes through the Worker on each request and is never stored or
// logged. Writing needs a second secret (`write`) that only the extension knows,
// stored as a hash, so the link alone can read but never change a feed.
import type { D1Database } from './db.ts';

/** 32 random bytes, base64url (no padding). The same shape for the token and the write key. */
export const SECRET = /^[A-Za-z0-9_-]{43}$/;
/** The largest .ics accepted (characters). A term of lessons with long notes stays far below. */
export const MAX_ICS = 1_500_000;
/** Feeds the extension hasn't refreshed for this long are deleted (an uninstalled extension). */
export const FEED_LIFETIME_DAYS = 30;

const encoder = new TextEncoder();
const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = (text: string) => crypto.subtle.digest('SHA-256', encoder.encode(text));

/** The row id for a token: hex SHA-256, so the id says nothing about the token. */
export const feedId = async (token: string) => toHex(await sha256(`feed-id:${token}`));
/** What's stored for the write key. */
export const writeHash = async (write: string) => toHex(await sha256(`feed-write:${write}`));
const feedKey = async (token: string) => crypto.subtle.importKey('raw', await sha256(`feed-key:${token}`), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const toBase64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** gzip, then AES-GCM with a fresh IV. Stored as base64(iv ‖ ciphertext). */
export async function seal(token: string, ics: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = await pipe(encoder.encode(ics), new CompressionStream('gzip'));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await feedKey(token), packed as BufferSource));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64(out);
}

export async function open(token: string, data: string): Promise<string> {
  const bytes = fromBase64(data);
  const packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await feedKey(token), bytes.subarray(12));
  return new TextDecoder().decode(await pipe(new Uint8Array(packed), new DecompressionStream('gzip')));
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** PUT /v1/feed {token, write, ics}. Only a whole iCalendar file is accepted, so this can't host anything else. */
export function parseFeed(body: unknown): { token: string; write: string; ics: string } | null {
  if (!isObject(body) || Object.keys(body).some((k) => !['token', 'write', 'ics'].includes(k))) return null;
  const { token, write, ics } = body;
  if (typeof token !== 'string' || !SECRET.test(token) || typeof write !== 'string' || !SECRET.test(write) || token === write) return null;
  if (typeof ics !== 'string' || ics.length > MAX_ICS || !ics.startsWith('BEGIN:VCALENDAR\r\n') || !ics.endsWith('END:VCALENDAR\r\n')) return null;
  return { token, write, ics };
}

/** DELETE /v1/feed {token, write}. */
export function parseFeedKeys(body: unknown): { token: string; write: string } | null {
  if (!isObject(body) || Object.keys(body).some((k) => !['token', 'write'].includes(k))) return null;
  const { token, write } = body;
  if (typeof token !== 'string' || !SECRET.test(token) || typeof write !== 'string' || !SECRET.test(write)) return null;
  return { token, write };
}

/**
 * Creates the feed, or replaces it when `write` matches the one it was created
 * with. False when the feed exists under another write key.
 */
export async function putFeed(db: D1Database, token: string, write: string, ics: string, day: string): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO feeds (id, write_hash, data, updated_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at WHERE feeds.write_hash = excluded.write_hash`,
    )
    .bind(await feedId(token), await writeHash(write), await seal(token, ics), day)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** Deletes the feed if `write` matches. True when it's gone (or never existed). */
export async function deleteFeed(db: D1Database, token: string, write: string): Promise<boolean> {
  const id = await feedId(token);
  const [, left] = await db.batch([
    db.prepare('DELETE FROM feeds WHERE id = ?1 AND write_hash = ?2').bind(id, await writeHash(write)),
    db.prepare('SELECT 1 AS x FROM feeds WHERE id = ?1').bind(id),
  ]);
  return !left?.results?.length;
}

/** The .ics for a token, or null when there is no such feed. */
export async function readFeed(db: D1Database, token: string): Promise<string | null> {
  const row = await db.prepare('SELECT data FROM feeds WHERE id = ?1').bind(await feedId(token)).first<{ data: string }>();
  return row ? open(token, row.data) : null;
}

/** The day (YYYY-MM-DD, UTC) before which feeds have expired. */
export const feedCutoff = (now = Date.now()) => new Date(now - FEED_LIFETIME_DAYS * 86_400_000).toISOString().slice(0, 10);

/** Deletes feeds not refreshed for FEED_LIFETIME_DAYS. Returns how many. */
export async function expireFeeds(db: D1Database, now = Date.now()): Promise<number> {
  const result = await db.prepare('DELETE FROM feeds WHERE updated_at < ?1').bind(feedCutoff(now)).run();
  return result.meta.changes ?? 0;
}
