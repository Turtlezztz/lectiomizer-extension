import { describe, expect, it } from 'vitest';
import { expiryCutoff, VOTE_LIFETIME_DAYS } from '../src/db.ts';
import { setup } from './helpers.ts';

const DAY = 86_400_000;
type Env = ReturnType<typeof setup>;
const count = (env: Env, table = 'votes') => (env.db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const setDate = (env: Env, date: string) => env.db.sqlite.prepare('UPDATE votes SET updated_at = ?').run(date);
const day = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);

describe('expiry (Cron Trigger)', () => {
  it('the cutoff is VOTE_LIFETIME_DAYS back', () => {
    expect(expiryCutoff(Date.UTC(2026, 11, 1))).toBe('2025-12-01');
    expect(VOTE_LIFETIME_DAYS).toBe(365);
  });

  it('deletes votes not changed for a year and keeps newer ones', async () => {
    const env = setup();
    await env.vote('1', 1);
    setDate(env, day((VOTE_LIFETIME_DAYS + 1) * DAY));
    await env.vote('2', -1);
    await env.vote('3', 1, '222');
    expect(count(env)).toBe(3);

    const worker = (await import('../src/worker.ts')).createWorker();
    await worker.scheduled({}, env.env);
    expect(count(env)).toBe(2);
    expect(await (await env.tally('1')).json()).toEqual({ score: null, myVote: 0 });
  });

  it('keeps a vote exactly at the limit, and changing a vote renews it', async () => {
    const env = setup();
    await env.vote('1', 1);
    setDate(env, day(VOTE_LIFETIME_DAYS * DAY));
    const worker = (await import('../src/worker.ts')).createWorker();
    await worker.scheduled({}, env.env);
    expect(count(env)).toBe(1);

    setDate(env, day((VOTE_LIFETIME_DAYS + 10) * DAY));
    await env.vote('1', -1);
    await worker.scheduled({}, env.env);
    expect(count(env)).toBe(1);
  });

  it('runs on an empty database (creates the tables)', async () => {
    const env = setup();
    const worker = (await import('../src/worker.ts')).createWorker();
    await expect(worker.scheduled({}, env.env)).resolves.toBeUndefined();
  });
});
