import { describe, expect, it } from 'vitest';
import { FEED_LIFETIME_DAYS, feedCutoff, open, seal } from '../src/feeds.ts';
import { createWorker } from '../src/worker.ts';
import { setup } from './helpers.ts';

const token = 'A'.repeat(42) + 'g';
const write = 'B'.repeat(42) + 'w';
const ics = (summary = 'Matematik') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:${summary}\r\nDESCRIPTION:Lektier: s. 12\\, opg. 3\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
type Env = ReturnType<typeof setup>;
const put = (env: Env, body: object) => env.call('PUT', '/v1/feed', body);
const get = (env: Env, t = token) => env.call('GET', `/v1/feed/${t}.ics`, undefined, { Origin: null, 'X-Lectiomizer-Key': null });
const rows = (env: Env) => env.db.sqlite.prepare('SELECT * FROM feeds').all() as Record<string, string>[];

describe('calendar feeds', () => {
  it('seal/open round-trips, and a wrong token cannot open it', async () => {
    const sealed = await seal(token, ics());
    expect(await open(token, sealed)).toBe(ics());
    await expect(open('C'.repeat(43), sealed)).rejects.toThrow();
  });

  it('PUT stores it, GET serves it as text/calendar without key or origin', async () => {
    const env = setup();
    expect((await put(env, { token, write, ics: ics() })).status).toBe(204);
    const response = await get(env);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toMatch(/^private/);
    expect(await response.text()).toBe(ics());
  });

  it('stores neither the token, the write key nor the plain text', async () => {
    const env = setup();
    await put(env, { token, write, ics: ics('Hemmelig fysik') });
    const [row] = rows(env);
    expect(Object.keys(row!).sort()).toEqual(['data', 'id', 'updated_at', 'write_hash']);
    const dump = JSON.stringify(rows(env));
    for (const secret of [token, write, 'Hemmelig', 'VCALENDAR']) expect(dump).not.toContain(secret);
    expect(row!.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('replaces with the same write key, refuses another', async () => {
    const env = setup();
    await put(env, { token, write, ics: ics('Før') });
    expect((await put(env, { token, write, ics: ics('Efter') })).status).toBe(204);
    expect(await (await get(env)).text()).toBe(ics('Efter'));
    expect((await put(env, { token, write: 'C'.repeat(43), ics: ics('Overtaget') })).status).toBe(403);
    expect(await (await get(env)).text()).toBe(ics('Efter'));
    expect(rows(env)).toHaveLength(1);
  });

  it('DELETE needs the write key', async () => {
    const env = setup();
    await put(env, { token, write, ics: ics() });
    expect((await env.call('DELETE', '/v1/feed', { token, write: 'C'.repeat(43) })).status).toBe(403);
    expect((await get(env)).status).toBe(200);
    expect((await env.call('DELETE', '/v1/feed', { token, write })).status).toBe(204);
    expect((await get(env)).status).toBe(404);
    // Deleting again is fine.
    expect((await env.call('DELETE', '/v1/feed', { token, write })).status).toBe(204);
  });

  it('an unknown token is a 404', async () => {
    const env = setup();
    expect((await get(env, 'Z'.repeat(43))).status).toBe(404);
  });

  it('rejects anything that is not a whole calendar, and bad secrets', async () => {
    const env = setup();
    for (const body of [
      { token, write, ics: '<html>hi</html>' },
      { token, write, ics: ics().slice(0, -2) },
      { token: 'short', write, ics: ics() },
      { token, write: token, ics: ics() },
      { token, write, ics: ics(), extra: 1 },
      { token, write },
    ])
      expect((await put(env, body)).status).toBe(400);
    expect((await put(env, { token, write, ics: 'BEGIN:VCALENDAR\r\n' + 'x'.repeat(2_100_000) + 'END:VCALENDAR\r\n' })).status).toBe(413);
  });

  it('PUT needs the client key and an allowed origin', async () => {
    const env = setup();
    expect((await env.call('PUT', '/v1/feed', { token, write, ics: ics() }, { 'X-Lectiomizer-Key': 'wrong' })).status).toBe(401);
    expect((await env.call('PUT', '/v1/feed', { token, write, ics: ics() }, { Origin: 'https://evil.example' })).status).toBe(403);
  });

  it('the Cron Trigger deletes feeds not refreshed for FEED_LIFETIME_DAYS', async () => {
    const env = setup();
    await put(env, { token, write, ics: ics() });
    const other = 'D'.repeat(43);
    await put(env, { token: other, write, ics: ics() });
    env.db.sqlite.prepare('UPDATE feeds SET updated_at = ?').run(feedCutoff(Date.now() - 86_400_000));
    await put(env, { token: other, write, ics: ics() }); // refreshed today
    await createWorker().scheduled({}, env.env);
    expect((await get(env)).status).toBe(404);
    expect((await get(env, other)).status).toBe(200);
    expect(FEED_LIFETIME_DAYS).toBe(30);
  });
});
