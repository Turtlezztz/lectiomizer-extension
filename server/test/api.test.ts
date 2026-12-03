import { describe, expect, it, vi } from 'vitest';
import { BURST_VOTES, MIN_VOTES, optOutSql } from '../src/db.ts';
import { roomKey, teacherKey } from '../src/keys.ts';
import { PEPPER, runSql, setup } from './helpers.ts';

type Env = ReturnType<typeof setup>;
const rows = (env: Env) => env.db.sqlite.prepare('SELECT * FROM votes').all() as Record<string, unknown>[];
const optOut = async (env: Env, teacherId = '111') => {
  await env.tally('0', teacherId); // creates the tables
  runSql(env.db, optOutSql(await teacherKey(PEPPER, '681', teacherId)));
};

describe('PUT /v1/vote', () => {
  it('upserts: one row per student and teacher, the latest value wins', async () => {
    const env = setup();
    expect((await env.vote('1', 1)).status).toBe(200);
    expect(await (await env.vote('1', -1)).json()).toEqual({ score: null, myVote: -1 });
    expect(rows(env)).toHaveLength(1);
    expect(rows(env)[0]!.value).toBe(-1);
  });

  it('0 deletes the vote', async () => {
    const env = setup();
    await env.vote('1', 1);
    expect(await (await env.vote('1', 0)).json()).toEqual({ score: null, myVote: 0 });
    expect(rows(env)).toHaveLength(0);
    expect((await env.vote('1', 0)).status).toBe(200);
  });

  it('stores only hashes, ±1 and the day — never the raw ids', async () => {
    const env = setup();
    await env.vote('4242424', 1, '7777777', '681');
    const [row] = rows(env);
    expect(Object.keys(row!).sort()).toEqual(['teacher_key', 'updated_at', 'value', 'voter_key']);
    expect(row!.teacher_key).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.voter_key).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const dump = JSON.stringify([rows(env), env.db.sqlite.prepare('SELECT * FROM bursts').all()]);
    expect(dump).not.toContain('4242424');
    expect(dump).not.toContain('7777777');
  });

  it('rejects malformed input', async () => {
    const env = setup();
    for (const body of [
      { schoolId: '681', teacherId: '1', studentId: '1', value: 2 },
      { schoolId: '681', teacherId: '1', studentId: '1', value: '1' },
      { schoolId: '681', teacherId: '1', studentId: 'abc', value: 1 },
      { schoolId: '681', teacherId: '1x', studentId: '1', value: 1 },
      { schoolId: '1234567', teacherId: '1', studentId: '1', value: 1 },
      { schoolId: '681', teacherId: '1'.repeat(16), studentId: '1', value: 1 },
      { schoolId: 681, teacherId: '1', studentId: '1', value: 1 },
      { schoolId: '681', teacherId: '1', studentId: '1', value: 1, name: 'Hans' },
      { schoolId: '681', teacherId: '1', value: 1 },
    ])
      expect((await env.call('PUT', '/v1/vote', body)).status).toBe(400);
    expect((await env.call('PUT', '/v1/vote', 'not json')).status).toBe(400);
    expect((await env.call('PUT', '/v1/vote', { pad: 'x'.repeat(2000) })).status).toBe(413);
  });

  it('rejects votes on a teacher who opted out', async () => {
    const env = setup();
    await optOut(env);
    const res = await env.vote('1', 1);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ optedOut: true });
    expect(rows(env)).toHaveLength(0);
  });

  it('limits votes per IP per hour', async () => {
    const env = setup({ VOTES_PER_HOUR: '3' });
    for (const s of ['1', '2', '3']) expect((await env.vote(s, 1)).status).toBe(200);
    expect((await env.vote('4', 1)).status).toBe(429);
    env.setIp('10.0.0.2');
    expect((await env.vote('4', 1)).status).toBe(200);
  });

  it(`allows at most ${BURST_VOTES} vote changes per teacher per 15 minutes`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
      const env = setup();
      for (let i = 1; i <= BURST_VOTES; i++) {
        env.setIp(`10.0.1.${i}`);
        expect((await env.vote(String(i), 1)).status).toBe(200);
      }
      const busy = await env.vote('999', 1);
      expect(busy.status).toBe(429);
      expect(await busy.json()).toEqual({ error: 'busy' });
      expect(rows(env)).toHaveLength(BURST_VOTES);
      // Other teachers are not affected.
      expect((await env.vote('999', 1, '222')).status).toBe(200);
      // The next window allows votes again, and the old window's counter is gone.
      vi.setSystemTime(new Date('2026-12-01T10:15:00Z'));
      expect((await env.vote('999', 1)).status).toBe(200);
      expect(env.db.sqlite.prepare('SELECT COUNT(*) AS n FROM bursts').get()).toEqual({ n: 1 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('POST /v1/tally', () => {
  it(`answers the score (👍 minus 👎, can be negative) once ${MIN_VOTES} students have voted, and the caller's own vote`, async () => {
    const env = setup();
    expect(await (await env.tally('1')).json()).toEqual({ score: null, myVote: 0 });
    for (let i = 1; i < MIN_VOTES; i++) await env.vote(String(i), -1);
    expect(await (await env.tally('1')).json()).toEqual({ score: null, myVote: -1 });
    await env.vote(String(MIN_VOTES), 1);
    expect(await (await env.tally('1')).json()).toEqual({ score: 2 - MIN_VOTES, myVote: -1 });
    expect(await (await env.tally('999')).json()).toEqual({ score: 2 - MIN_VOTES, myVote: 0 });
    for (let i = 1; i <= 10; i++) await env.vote(String(100 + i), 1);
    expect(await (await env.tally(String(MIN_VOTES))).json()).toEqual({ score: 12 - MIN_VOTES, myVote: 1 });
    // Removing votes hides the score again.
    for (let i = 1; i <= 10; i++) await env.vote(String(100 + i), 0);
    await env.vote('1', 0);
    expect(await (await env.tally('999')).json()).toEqual({ score: null, myVote: 0 });
    // Another teacher's score is separate.
    expect(await (await env.tally('2', '222')).json()).toEqual({ score: null, myVote: 0 });
  });

  it('hides the score in the answer to a vote too, until there are enough votes', async () => {
    const env = setup();
    for (let i = 1; i < MIN_VOTES; i++) expect(await (await env.vote(String(i), 1)).json()).toEqual({ score: null, myVote: 1 });
    expect(await (await env.vote('99', -1)).json()).toEqual({ score: MIN_VOTES - 2, myVote: -1 });
  });

  it('gives extensions without ?hidden=1 (2.2.12 and older) 0 for a hidden score, so they keep their buttons', async () => {
    const env = setup();
    const body = (teacherId: string) => ({ schoolId: '681', teacherId, studentId: '1' });
    expect(await (await env.call('PUT', '/v1/vote', { ...body('111'), value: 1 })).json()).toEqual({ score: 0, myVote: 1 });
    expect(await (await env.call('POST', '/v1/tally', body('111'))).json()).toEqual({ score: 0, myVote: 1 });
    expect(await (await env.call('POST', '/v1/tallies', { schoolId: '681', studentId: '1', teacherIds: ['111'] })).json()).toEqual({ tallies: { '111': { score: 0, myVote: 1 } } });
    for (let i = 2; i <= MIN_VOTES; i++) await env.vote(String(i), 1);
    expect(await (await env.call('POST', '/v1/tally', body('111'))).json()).toEqual({ score: MIN_VOTES, myVote: 1 });
  });

  it('answers optedOut for a teacher who opted out', async () => {
    const env = setup();
    await optOut(env);
    expect(await (await env.tally('1')).json()).toEqual({ optedOut: true });
  });

  it('only exposes the two endpoints', async () => {
    const env = setup();
    expect((await env.call('POST', '/v1/vote', { schoolId: '681', teacherId: '1', studentId: '1', value: 1 })).status).toBe(404);
    expect((await env.call('GET', '/v1/tally', null)).status).toBe(404);
    expect((await env.call('PUT', '/v1/optout', {})).status).toBe(404);
  });
});

describe('POST /v1/tallies', () => {
  const many = (env: Env, studentId: string, teacherIds: string[]) => env.call('POST', '/v1/tallies?hidden=1', { schoolId: '681', studentId, teacherIds });

  it('answers every teacher\'s tally in one call, the same as /v1/tally', async () => {
    const env = setup();
    for (let i = 1; i <= MIN_VOTES + 1; i++) await env.vote(String(i), 1, '111');
    await env.vote('1', -1, '222');
    await optOut(env, '333');
    const res = await many(env, '1', ['111', '222', '333', '444']);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      tallies: { '111': { score: MIN_VOTES + 1, myVote: 1 }, '222': { score: null, myVote: -1 }, '333': { optedOut: true }, '444': { score: null, myVote: 0 } },
    });
    for (const t of ['111', '222', '333', '444']) expect((await (await many(env, '2', [t])).json()).tallies[t]).toEqual(await (await env.tally('2', t)).json());
  });

  it('takes up to 48 distinct teachers and rejects malformed input', async () => {
    const env = setup();
    const ids = Array.from({ length: 48 }, (_, i) => String(100000000000000 + i));
    expect((await many(env, '1', ids)).status).toBe(200);
    expect((await many(env, '1', [...ids, '1'])).status).toBe(400);
    expect((await many(env, '1', [])).status).toBe(400);
    expect((await many(env, '1', ['1', '1'])).status).toBe(400);
    expect((await many(env, '1', ['1x'])).status).toBe(400);
    expect((await many(env, 'abc', ['1'])).status).toBe(400);
    expect((await env.call('POST', '/v1/tallies', { schoolId: '681', studentId: '1', teacherIds: ['1'], name: 'Hans' })).status).toBe(400);
  });
});

describe('rooms', () => {
  const roomVote = (env: Env, studentId: string, value: number, roomId = '8') => env.call('PUT', '/v1/vote?hidden=1', { schoolId: '681', roomId, studentId, value });
  const roomTally = (env: Env, studentId: string, roomId = '8') => env.call('POST', '/v1/tally?hidden=1', { schoolId: '681', roomId, studentId });

  it('rates a room like a teacher, but shows the score at once', async () => {
    const env = setup();
    expect(await (await roomTally(env, '1')).json()).toEqual({ score: 0, myVote: 0 });
    expect(await (await roomVote(env, '1', 1)).json()).toEqual({ score: 1, myVote: 1 });
    expect(await (await roomVote(env, '2', -1)).json()).toEqual({ score: 0, myVote: -1 });
    expect(await (await roomVote(env, '3', -1)).json()).toEqual({ score: -1, myVote: -1 });
    expect(await (await roomTally(env, '1')).json()).toEqual({ score: -1, myVote: 1 });
    expect(await (await roomVote(env, '1', 0)).json()).toEqual({ score: -2, myVote: 0 });
  });

  it('keeps a room apart from the teacher with the same id', async () => {
    const env = setup();
    await roomVote(env, '1', 1, '111');
    expect(await (await env.tally('1', '111')).json()).toEqual({ score: null, myVote: 0 });
    expect(rows(env).map((r) => r.teacher_key)).toEqual([await roomKey(PEPPER, '681', '111')]);
    expect(rows(env)[0]!.teacher_key).not.toBe(await teacherKey(PEPPER, '681', '111'));
  });

  it('answers many rooms in one call with roomIds', async () => {
    const env = setup();
    await roomVote(env, '1', -1, '8');
    const res = await env.call('POST', '/v1/tallies?hidden=1', { schoolId: '681', studentId: '1', roomIds: ['8', '9'] });
    expect(await res.json()).toEqual({ tallies: { '8': { score: -1, myVote: -1 }, '9': { score: 0, myVote: 0 } } });
  });

  it('rejects a body with both a teacher and a room', async () => {
    const env = setup();
    expect((await env.call('PUT', '/v1/vote', { schoolId: '681', teacherId: '1', roomId: '8', studentId: '1', value: 1 })).status).toBe(400);
    expect((await env.call('POST', '/v1/tallies', { schoolId: '681', studentId: '1', teacherIds: ['1'], roomIds: ['8'] })).status).toBe(400);
    expect((await env.call('POST', '/v1/tally', { schoolId: '681', roomId: 'A12', studentId: '1' })).status).toBe(400);
  });
});

describe('access', () => {
  const ids = { schoolId: '681', teacherId: '1', studentId: '1' };

  it('requires the client key', async () => {
    const env = setup();
    expect((await env.call('POST', '/v1/tally', ids, { 'X-Lectiomizer-Key': null })).status).toBe(401);
    expect((await env.call('POST', '/v1/tally', ids, { 'X-Lectiomizer-Key': 'wrong' })).status).toBe(401);
    expect((await env.call('POST', '/v1/tally', ids)).status).toBe(200);
  });

  it("turns away other origins and allows the extension's", async () => {
    const env = setup();
    expect((await env.call('POST', '/v1/tally', ids, { Origin: 'https://evil.example' })).status).toBe(403);
    const moz = 'moz-extension://0a1b2c3d-1111-2222-3333-444455556666';
    const ok = await env.call('POST', '/v1/tally', ids, { Origin: moz });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(moz);
    const preflight = await env.call('OPTIONS', '/v1/vote', null, { Origin: moz, 'X-Lectiomizer-Key': null });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-headers')).toContain('X-Lectiomizer-Key');
  });

  it('refuses to answer until PEPPER, CLIENT_KEY and the database are set up', async () => {
    expect((await setup({ PEPPER: '' }).tally('1')).status).toBe(503);
    expect((await setup({ PEPPER: 'short' }).tally('1')).status).toBe(503);
    expect((await setup({ CLIENT_KEY: '' }).tally('1')).status).toBe(503);
    expect((await setup({ DB: undefined as never }).tally('1')).status).toBe(503);
  });
});
