import { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/db.ts';
import { createWorker, type Env } from '../src/worker.ts';

export const PEPPER = 'test-pepper-that-is-at-least-32-characters-long';
export const CLIENT_KEY = 'test-client-key';
export const ORIGIN = 'chrome-extension://bcjodfpidkofibnfmdobgdmgdelekhdc';

/** A node:sqlite stand-in for the bit of D1 the Worker uses. batch() is atomic, like D1's. */
export function fakeD1(sqlite = new DatabaseSync(':memory:')): D1Database & { sqlite: DatabaseSync } {
  const statement = (sql: string, params: unknown[] = []): D1PreparedStatement & { exec(): D1Result } => {
    const exec = (): D1Result => {
      const stmt = sqlite.prepare(sql);
      if (stmt.columns().length) return { results: stmt.all(...(params as never[])) as unknown[], meta: { changes: 0 } };
      const info = stmt.run(...(params as never[]));
      return { results: [], meta: { changes: Number(info.changes) } };
    };
    return {
      bind: (...values) => statement(sql, values),
      first: async <T,>() => (exec().results?.[0] ?? null) as T | null,
      run: async () => exec(),
      all: async <T,>() => exec() as D1Result<T>,
      exec,
    };
  };
  return {
    sqlite,
    prepare: (sql) => statement(sql),
    batch: async <T,>(statements: D1PreparedStatement[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map((s) => (s as ReturnType<typeof statement>).exec());
        sqlite.exec('COMMIT');
        return results as D1Result<T>[];
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export function setup(vars: Partial<Env> = {}, turnstileFetch?: typeof fetch) {
  const db = fakeD1();
  const worker = createWorker({ turnstileFetch });
  let ip = '10.0.0.1';
  const env: Env = { DB: db, PEPPER, CLIENT_KEY, VOTES_PER_HOUR: '1000', VOTES_PER_HOUR_V6: '1000', STUDENTS_PER_IP: '1000', STUDENTS_PER_IP_V6: '1000', RATE_PER_MINUTE: '1000', ...vars };
  const call = (method: string, path: string, body: unknown, headers: Record<string, string | null> = {}) => {
    const h: Record<string, string> = {};
    for (const [k, v] of Object.entries({ 'Content-Type': 'application/json', Origin: ORIGIN, 'X-Lectiomizer-Key': CLIENT_KEY, 'CF-Connecting-IP': ip, ...headers })) if (v !== null) h[k] = v;
    return worker.fetch(new Request(`https://lectiomizer.turtlezz.dk${path}`, { method, headers: h, body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), env);
  };
  return {
    db,
    env,
    setIp: (next: string) => (ip = next),
    vote: (studentId: string, value: number, teacherId = '111', schoolId = '681') => call('PUT', '/v1/vote?hidden=1', { schoolId, teacherId, studentId, value }),
    tally: (studentId: string, teacherId = '111', schoolId = '681') => call('POST', '/v1/tally?hidden=1', { schoolId, teacherId, studentId }),
    call,
  };
}

/** Runs SQL statements (as printed by the opt-out script) against the fake database. */
export const runSql = (db: { sqlite: DatabaseSync }, sql: string[]) => db.sqlite.exec(sql.join('\n'));
