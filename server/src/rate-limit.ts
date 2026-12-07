// Fixed-window counters per client, in the Worker's memory only. IPs are never
// written to D1 or logged; even in memory they are kept as a salted hash whose
// salt is random per isolate. Each Cloudflare isolate has its own counters, so
// this is best effort: it stops one client hammering, not a distributed attack.

// Made on the first request: Workers don't allow random values at module scope (startup).
let salt: string | undefined;

export async function clientHash(ip: string) {
  salt ??= crypto.getRandomValues(new Uint8Array(16)).join('.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}`));
  return btoa(String.fromCharCode(...new Uint8Array(digest).slice(0, 16)));
}

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Counts one hit for the client; false once it is over the limit for this window. */
  hit(client: string): boolean {
    const now = this.now();
    if (this.windows.size > 10_000) this.sweep(now);
    const entry = this.windows.get(client);
    if (!entry || now - entry.start >= this.windowMs) {
      this.windows.set(client, { start: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }

  sweep(now = this.now()) {
    for (const [key, entry] of this.windows) if (now - entry.start >= this.windowMs) this.windows.delete(key);
  }
}

/**
 * Fixed-window count of distinct values per client: how many different students one IP
 * (or one Turnstile session) votes as. A real device has one student; a script making up
 * elev-ids has hundreds. Values should be hashed before they get here (clientHash).
 */
export class DistinctLimiter {
  private readonly windows = new Map<string, { start: number; seen: Set<string> }>();
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(windowMs: number, now: () => number = Date.now) {
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Records value for the client; false once it would be more than `limit` distinct values this window. A value already seen always passes. */
  hit(client: string, value: string, limit: number): boolean {
    const now = this.now();
    if (this.windows.size > 10_000) this.sweep(now);
    let entry = this.windows.get(client);
    if (!entry || now - entry.start >= this.windowMs) this.windows.set(client, (entry = { start: now, seen: new Set() }));
    if (entry.seen.has(value)) return true;
    if (entry.seen.size >= limit) return false;
    entry.seen.add(value);
    return true;
  }

  sweep(now = this.now()) {
    for (const [key, entry] of this.windows) if (now - entry.start >= this.windowMs) this.windows.delete(key);
  }
}
