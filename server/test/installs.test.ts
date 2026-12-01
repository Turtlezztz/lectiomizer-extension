import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

type Env = ReturnType<typeof setup>;
const install = (env: Env, headers: Record<string, string | null> = {}) => env.call('POST', '/v1/install', {}, headers);
const stats = (env: Env, headers: Record<string, string | null> = {}) => env.call('GET', '/v1/stats', null, { Origin: 'https://lectiomizer.dk', 'X-Lectiomizer-Key': null, ...headers });

describe('POST /v1/install', () => {
  it('counts installs per day and stores nothing else', async () => {
    const env = setup();
    expect((await install(env)).status).toBe(204);
    env.setIp('10.0.0.2');
    expect((await install(env)).status).toBe(204);
    const rows = env.db.sqlite.prepare('SELECT * FROM installs').all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(['count', 'day']);
    expect(rows[0]!.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rows[0]!.count).toBe(2);
    expect(JSON.stringify(rows)).not.toContain('10.0.0');
  });

  it('needs the client key and an extension origin, like the votes', async () => {
    const env = setup();
    expect((await install(env, { 'X-Lectiomizer-Key': null })).status).toBe(401);
    expect((await install(env, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await stats(env)).status).toBe(200);
    expect(await (await stats(env)).json()).toEqual({ installs: 0 });
  });

  it('limits installs per IP per hour', async () => {
    const env = setup({ INSTALLS_PER_HOUR: '3' });
    for (let i = 0; i < 3; i++) expect((await install(env)).status).toBe(204);
    expect((await install(env)).status).toBe(429);
    env.setIp('10.0.0.9');
    expect((await install(env)).status).toBe(204);
  });
});

describe('GET /v1/stats', () => {
  it('answers the total for any origin, without the key, and lets browsers cache it', async () => {
    const env = setup();
    await install(env);
    await install(env);
    const res = await stats(env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ installs: 2 });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('cache-control')).toContain('max-age');
  });

  it('works before any other call has created the tables', async () => {
    expect(await (await stats(setup())).json()).toEqual({ installs: 0 });
  });

  it('is read-only', async () => {
    const env = setup();
    expect((await env.call('POST', '/v1/stats', {})).status).toBe(404);
  });
});
