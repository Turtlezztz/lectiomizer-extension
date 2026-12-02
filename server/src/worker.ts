// The Cloudflare Worker: PUT /v1/vote, POST /v1/tally and POST /v1/tallies, POST /v1/install
// (the extension counts a new install) and GET /v1/stats (the website reads the count), nothing
// else, plus a daily Cron Trigger (scheduled) that deletes votes older than a year.
// No request logging, no analytics. Raw ids are hashed at once and never
// stored or logged; client IPs only reach the in-memory rate limiter.
import { BURST_VOTES, bump, countInstall, expireVotes, installTotal, migrate, setVote, tallies, tally, type D1Database, type Tally } from './db.ts';
import { safeEqual, teacherKey, voterKey } from './keys.ts';
import { clientHash, RateLimiter } from './rate-limit.ts';
import { parseIds, parseMany, parseVote, type Ids } from './validate.ts';

export interface Env {
  DB: D1Database;
  /** Secret: the HMAC key for every hash. At least 32 characters. Never change it. */
  PEPPER: string;
  /** Secret: the speed-bump key built into the extension (WXT_VOTES_KEY). Not real authentication. */
  CLIENT_KEY: string;
  /** Optional: comma-separated origins, `*` at the end as a wildcard. */
  ALLOWED_ORIGINS?: string;
  RATE_PER_MINUTE?: string;
  VOTES_PER_HOUR?: string;
  INSTALLS_PER_HOUR?: string;
  /** The website (../website), served from the same domain. Missing in tests and local runs. */
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

/** Browsers that have seen the site over HTTPS use only HTTPS for a year. */
export const HSTS = 'max-age=31536000';

export const DEFAULT_ORIGINS = ['chrome-extension://bcjodfpidkofibnfmdobgdmgdelekhdc', 'moz-extension://*', 'safari-web-extension://*'];
export const KEY_HEADER = 'X-Lectiomizer-Key';
const MAX_BODY = 512;
/** POST /v1/tallies carries up to 48 teacher ids. */
const MAX_MANY_BODY = 1024;

/** Exact origins, or a prefix ending in * (moz-extension://* — Firefox ids are random per install). */
export const originAllowed = (origin: string, allowed: string[]) => allowed.some((a) => (a.endsWith('*') ? origin.startsWith(a.slice(0, -1)) : origin === a));

const int = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function createWorker() {
  let calls: RateLimiter | null = null;
  let votes: RateLimiter | null = null;
  let installs: RateLimiter | null = null;
  let migrated: Promise<void> | null = null;
  const ready = (db: D1Database) =>
    (migrated ??= migrate(db).catch((error) => {
      migrated = null;
      throw error;
    }));

  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      const url = new URL(request.url);
      // Plain http: send everything to https first, website and API alike.
      if (url.protocol === 'http:') {
        url.protocol = 'https:';
        return new Response(null, { status: 301, headers: { Location: url.toString() } });
      }
      // Everything outside /v1/ is the website.
      if (!url.pathname.startsWith('/v1/')) {
        if (!env.ASSETS) return new Response('Not found', { status: 404 });
        const page = await env.ASSETS.fetch(request);
        const response = new Response(page.body, page);
        response.headers.set('Strict-Transport-Security', HSTS);
        return response;
      }

      const allowed = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) : DEFAULT_ORIGINS;
      const origin = request.headers.get('Origin');
      const cors: Record<string, string> =
        origin && originAllowed(origin, allowed)
          ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'PUT, POST', 'Access-Control-Allow-Headers': `Content-Type, ${KEY_HEADER}`, 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
          : {};
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors } });
      const route = `${request.method} ${url.pathname}`;

      // The install count for the website: public, read-only, the same for everyone.
      if (route === 'GET /v1/stats') {
        const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' };
        if (!env.DB) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 503, headers });
        try {
          await ready(env.DB);
          return new Response(JSON.stringify({ installs: await installTotal(env.DB) }), { headers });
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return new Response(JSON.stringify({ error: 'server' }), { status: 500, headers: { ...headers, 'Cache-Control': 'no-store' } });
        }
      }

      if (!env.DB || !env.PEPPER || env.PEPPER.length < 32 || !env.CLIENT_KEY) return json({ error: 'not_configured' }, 503);
      // Only the extension may call. A page from any other origin is turned away
      // (requests without an Origin, e.g. curl, can't be told apart).
      if (origin && !originAllowed(origin, allowed)) return json({ error: 'origin' }, 403);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

      if (route !== 'PUT /v1/vote' && route !== 'POST /v1/tally' && route !== 'POST /v1/tallies' && route !== 'POST /v1/install') return json({ error: 'not_found' }, 404);
      // A speed bump against casual scripts, not authentication: the key ships inside the extension.
      if (!safeEqual(request.headers.get(KEY_HEADER) ?? '', env.CLIENT_KEY)) return json({ error: 'key' }, 401);

      calls ??= new RateLimiter(int(env.RATE_PER_MINUTE, 60), 60_000);
      votes ??= new RateLimiter(int(env.VOTES_PER_HOUR, 20), 60 * 60_000);
      const client = await clientHash(request.headers.get('CF-Connecting-IP') ?? 'unknown');
      if (!calls.hit(client)) return json({ error: 'rate_limited' }, 429);

      // A new install: no body, nothing stored but today's count. A whole class may install
      // from one school IP, so the limit is per hour and generous, but it stops a loop.
      if (route === 'POST /v1/install') {
        installs ??= new RateLimiter(int(env.INSTALLS_PER_HOUR, 60), 60 * 60_000);
        if (!installs.hit(client)) return json({ error: 'rate_limited' }, 429);
        try {
          await ready(env.DB);
          await countInstall(env.DB);
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...cors } });
        } catch (error) {
          console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
          return json({ error: 'server' }, 500);
        }
      }

      const maxBody = route === 'POST /v1/tallies' ? MAX_MANY_BODY : MAX_BODY;
      if (Number(request.headers.get('Content-Length') ?? 0) > maxBody) return json({ error: 'too_large' }, 413);
      const text = await request.text();
      if (text.length > maxBody) return json({ error: 'too_large' }, 413);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'invalid' }, 400);
      }

      try {
        await ready(env.DB);
        const keysOf = async (ids: Ids) => {
          const tKey = await teacherKey(env.PEPPER, ids.schoolId, ids.teacherId);
          return { tKey, vKey: await voterKey(env.PEPPER, ids.schoolId, ids.studentId, tKey) };
        };

        // Extensions up to 2.2.12 drop a tally whose score is null (and with it the
        // 👍/👎 buttons), so they get 0 for a hidden score. Newer ones ask with ?hidden=1.
        const old = url.searchParams.get('hidden') !== '1';
        const out = (t: Tally): Tally => (old && !('optedOut' in t) && t.score === null ? { ...t, score: 0 } : t);

        if (route === 'POST /v1/tallies') {
          // The teacher list: every teacher's tally in one call, keyed by teacher id.
          const input = parseMany(body);
          if (!input) return json({ error: 'invalid' }, 400);
          const pairs = await Promise.all(input.teacherIds.map(async (teacherId) => {
            const { tKey, vKey } = await keysOf({ schoolId: input.schoolId, teacherId, studentId: input.studentId });
            return [tKey, vKey] as [string, string];
          }));
          const answers = await tallies(env.DB, pairs);
          return json({ tallies: Object.fromEntries(input.teacherIds.map((id, i) => [id, out(answers[i])])) });
        }

        if (route === 'POST /v1/tally') {
          const input = parseIds(body);
          if (!input) return json({ error: 'invalid' }, 400);
          const { tKey, vKey } = await keysOf(input);
          return json(out(await tally(env.DB, tKey, vKey)));
        }

        const input = parseVote(body);
        if (!input) return json({ error: 'invalid' }, 400);
        if (!votes.hit(client)) return json({ error: 'rate_limited' }, 429);
        const { tKey, vKey } = await keysOf(input);
        const current = await tally(env.DB, tKey, vKey);
        if ('optedOut' in current) return json({ optedOut: true }, 403);
        // Burst limit per teacher: many votes on one teacher in a short time looks like ballot stuffing.
        if ((await bump(env.DB, tKey)) > BURST_VOTES) return json({ error: 'busy' }, 429);
        if (!(await setVote(env.DB, tKey, vKey, input.value))) return json({ optedOut: true }, 403);
        return json(out(await tally(env.DB, tKey, vKey)));
      } catch (error) {
        // Never log the request or the error's message (it could quote input), only its kind.
        console.error(`Fejl: ${(error as Error)?.name ?? 'ukendt'}`);
        return json({ error: 'server' }, 500);
      }
    },

    /** The Cron Trigger (daily): deletes votes that haven't been changed for a year. */
    async scheduled(_event: unknown, env: Env): Promise<void> {
      if (!env.DB) return;
      await migrate(env.DB);
      const deleted = await expireVotes(env.DB);
      // Only a count, nothing about whose votes.
      console.log(`Udløbne stemmer slettet: ${deleted}`);
    },
  };
}

export default createWorker();
