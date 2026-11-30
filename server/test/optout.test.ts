import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { optOutSql, undoOptOutSql } from '../src/db.ts';
import { teacherKey } from '../src/keys.ts';
import { PEPPER, runSql, setup } from './helpers.ts';

const SCRIPT = join(import.meta.dirname, '../src/optout.ts');
const run = (args: string[], env: Record<string, string> = { PEPPER }) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8' });

const counts = (env: ReturnType<typeof setup>, key: string) => ({
  votes: (env.db.sqlite.prepare('SELECT COUNT(*) AS n FROM votes WHERE teacher_key = ?').get(key) as { n: number }).n,
  opted: !!env.db.sqlite.prepare('SELECT 1 FROM optouts WHERE teacher_key = ?').get(key),
});

describe('optout script', () => {
  it('prints SQL with only the hash, never the raw ids', async () => {
    const res = run(['681', '5551234']);
    expect(res.status).toBe(0);
    const key = await teacherKey(PEPPER, '681', '5551234');
    expect(res.stdout).toContain(key);
    expect(res.stdout).not.toContain('5551234');
    expect(res.stdout).not.toMatch(/\b681\b/);
    expect(res.stdout).toContain('INSERT OR IGNORE INTO optouts');
  });

  it("the SQL deletes the teacher's votes, blocks new ones and leaves other teachers alone", async () => {
    const env = setup();
    for (const s of ['1', '2', '3']) await env.vote(s, 1, '5551234');
    await env.vote('1', 1, '222');
    const key = await teacherKey(PEPPER, '681', '5551234');
    const sql = run(['681', '5551234']).stdout.split('\n').filter((l) => l && !l.startsWith('--'));
    runSql(env.db, sql);
    expect(counts(env, key)).toEqual({ votes: 0, opted: true });
    expect(counts(env, await teacherKey(PEPPER, '681', '222'))).toEqual({ votes: 1, opted: false });
    expect((await env.vote('9', 1, '5551234')).status).toBe(403);
    // Running it twice is harmless.
    runSql(env.db, sql);
    expect(counts(env, key)).toEqual({ votes: 0, opted: true });
  });

  it('undo allows votes again (the deleted votes stay deleted)', async () => {
    const env = setup();
    await env.vote('1', 1, '5551234');
    const key = await teacherKey(PEPPER, '681', '5551234');
    runSql(env.db, optOutSql(key));
    const undo = run(['--undo', '681', '5551234']);
    expect(undo.status).toBe(0);
    expect(undo.stdout).toContain(undoOptOutSql(key)[0]);
    runSql(env.db, undoOptOutSql(key));
    expect(counts(env, key)).toEqual({ votes: 0, opted: false });
    expect((await env.vote('1', 1, '5551234')).status).toBe(200);
  });

  it('refuses to run without PEPPER or with bad ids', () => {
    expect(run(['681', '5551234'], {}).status).toBe(1);
    expect(run(['681', 'abc']).status).toBe(1);
    expect(run(['681']).status).toBe(1);
  });
});
