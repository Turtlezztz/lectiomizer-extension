// D1 storage. Only HMAC keys, ±1 and dates (day precision), plus a short-lived
// per-teacher counter for the burst limit (see bump()), a count of new
// installs per day (see countInstall()) and encrypted calendar feeds (feeds.ts).

/** Burst limit: at most this many vote changes per teacher… */
export const BURST_VOTES = 100;
/** …per window of this length. */
export const BURST_WINDOW_MS = 15 * 60_000;

export type VoteValue = -1 | 0 | 1;
/** A teacher's score is only shown once this many students have voted on them. */
export const MIN_VOTES = 5;
/** A room's score is shown at once. */
export const ROOM_MIN_VOTES = 0;
/**
 * score = 👍 minus 👎 (can be negative), or null while fewer than MIN_VOTES
 * have voted. myVote is the caller's own vote.
 */
export type Tally = { optedOut: true } | { score: number | null; myVote: VoteValue };

/** The score to show: null until `min` students have voted. */
const shown = (sum: unknown, count: unknown, min: number) => (Number(count ?? 0) >= min ? Number(sum ?? 0) : null);

// The part of Cloudflare's D1 API used here (tests use a node:sqlite stand-in).
export interface D1Result<T = unknown> {
  results?: T[];
  meta: { changes?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<D1Result>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS votes (teacher_key TEXT NOT NULL, voter_key TEXT NOT NULL, value INTEGER NOT NULL CHECK (value IN (-1, 1)), updated_at TEXT NOT NULL, PRIMARY KEY (teacher_key, voter_key)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS optouts (teacher_key TEXT PRIMARY KEY, created_at TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS bursts (teacher_key TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (teacher_key, window)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS installs (day TEXT PRIMARY KEY, count INTEGER NOT NULL) WITHOUT ROWID`,
  // Calendar feeds (feeds.ts): id and write_hash are hashes, data is encrypted with a key only the link holds.
  `CREATE TABLE IF NOT EXISTS feeds (id TEXT PRIMARY KEY, write_hash TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL)`,
];

/** Creates the tables if they're missing (idempotent), so a fresh D1 database needs no manual setup. */
export async function migrate(db: D1Database) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
}

/** Today as YYYY-MM-DD (UTC): nothing is stored more precisely than the day. */
export const today = () => new Date().toISOString().slice(0, 10);

export async function isOptedOut(db: D1Database, teacherKey: string) {
  return !!(await db.prepare('SELECT 1 AS x FROM optouts WHERE teacher_key = ?1').bind(teacherKey).first());
}

export async function tally(db: D1Database, teacherKey: string, voterKey: string, min = MIN_VOTES): Promise<Tally> {
  const [opted, sum, mine] = await db.batch<Record<string, number>>([
    db.prepare('SELECT 1 AS x FROM optouts WHERE teacher_key = ?1').bind(teacherKey),
    db.prepare('SELECT COALESCE(SUM(value), 0) AS score, COUNT(*) AS votes FROM votes WHERE teacher_key = ?1').bind(teacherKey),
    db.prepare('SELECT value FROM votes WHERE teacher_key = ?1 AND voter_key = ?2').bind(teacherKey, voterKey),
  ]);
  if (opted?.results?.length) return { optedOut: true };
  const myVote = (mine?.results?.[0]?.value ?? 0) as VoteValue;
  return { score: shown(sum?.results?.[0]?.score, sum?.results?.[0]?.votes, min), myVote };
}

/**
 * tally() for several teachers in one batch: pairs of [teacherKey, voterKey], at
 * most 48 (D1 allows 100 bound parameters per query). Answers in the same order.
 */
export async function tallies(db: D1Database, pairs: Array<[teacherKey: string, voterKey: string]>, min = MIN_VOTES): Promise<Tally[]> {
  const keys = pairs.map(([t]) => t);
  const list = keys.map((_, i) => `?${i + 1}`).join(', ');
  const [opted, sums, mine] = await db.batch<Record<string, string | number>>([
    db.prepare(`SELECT teacher_key FROM optouts WHERE teacher_key IN (${list})`).bind(...keys),
    db.prepare(`SELECT teacher_key, SUM(value) AS score, COUNT(*) AS votes FROM votes WHERE teacher_key IN (${list}) GROUP BY teacher_key`).bind(...keys),
    db
      .prepare(`SELECT teacher_key, value FROM votes WHERE (teacher_key, voter_key) IN (VALUES ${pairs.map((_, i) => `(?${2 * i + 1}, ?${2 * i + 2})`).join(', ')})`)
      .bind(...pairs.flat()),
  ]);
  const optedOut = new Set((opted?.results ?? []).map((r) => r.teacher_key));
  const score = new Map((sums?.results ?? []).map((r) => [r.teacher_key, shown(r.score, r.votes, min)]));
  const own = new Map((mine?.results ?? []).map((r) => [r.teacher_key, Number(r.value) as VoteValue]));
  return keys.map((t) => (optedOut.has(t) ? { optedOut: true } : { score: score.has(t) ? score.get(t)! : shown(0, 0, min), myVote: own.get(t) ?? 0 }));
}

/**
 * Counts one vote change on the teacher and returns how many there have been in
 * the current 15-minute window. Older windows are deleted on every call, so a
 * row never outlives the window by more than one vote anywhere.
 */
export async function bump(db: D1Database, teacherKey: string, now = Date.now()): Promise<number> {
  const window = Math.floor(now / BURST_WINDOW_MS);
  const [, counted] = await db.batch<{ count: number }>([
    db.prepare('DELETE FROM bursts WHERE window < ?1').bind(window),
    db
      .prepare('INSERT INTO bursts (teacher_key, window, count) VALUES (?1, ?2, 1) ON CONFLICT (teacher_key, window) DO UPDATE SET count = count + 1 RETURNING count')
      .bind(teacherKey, window),
  ]);
  return Number(counted?.results?.[0]?.count ?? 0);
}

/**
 * Sets (±1) or removes (0) a vote, unless the teacher has opted out. The opt-out
 * check is part of the same statement, so an opt-out can't slip in between.
 * Returns false when the teacher has opted out.
 */
export async function setVote(db: D1Database, teacherKey: string, voterKey: string, value: VoteValue): Promise<boolean> {
  if (value === 0) {
    await db.prepare('DELETE FROM votes WHERE teacher_key = ?1 AND voter_key = ?2').bind(teacherKey, voterKey).run();
    return !(await isOptedOut(db, teacherKey));
  }
  const result = await db
    .prepare(
      `INSERT INTO votes (teacher_key, voter_key, value, updated_at)
       SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM optouts WHERE teacher_key = ?1)
       ON CONFLICT (teacher_key, voter_key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(teacherKey, voterKey, value, today())
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/**
 * Counts one new install on today's row. Only the day and a number are stored:
 * no id, no IP, nothing that tells installs apart.
 */
export async function countInstall(db: D1Database, day = today()) {
  await db.prepare('INSERT INTO installs (day, count) VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET count = count + 1').bind(day).run();
}

/** Every install counted so far (the website shows it). */
export async function installTotal(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT COALESCE(SUM(count), 0) AS total FROM installs').first<{ total: number }>();
  return Number(row?.total ?? 0);
}

/** Votes not changed for this long are deleted (see expireVotes). */
export const VOTE_LIFETIME_DAYS = 365;

/** The day (YYYY-MM-DD, UTC) before which votes have expired. */
export const expiryCutoff = (now = Date.now()) => new Date(now - VOTE_LIFETIME_DAYS * 86_400_000).toISOString().slice(0, 10);

/**
 * Deletes votes that haven't been changed for VOTE_LIFETIME_DAYS, and burst
 * counters from past windows. Run daily by the Worker's Cron Trigger.
 * Returns how many votes were deleted.
 */
export async function expireVotes(db: D1Database, now = Date.now()): Promise<number> {
  const [deleted] = await db.batch([
    db.prepare('DELETE FROM votes WHERE updated_at < ?1').bind(expiryCutoff(now)),
    db.prepare('DELETE FROM bursts WHERE window < ?1').bind(Math.floor(now / BURST_WINDOW_MS)),
  ]);
  return deleted?.meta.changes ?? 0;
}

/**
 * SQL for an opt-out: block new votes first, then delete the old ones, so the
 * result is right even if the statements run one by one. Only the hash appears.
 */
export const optOutSql = (teacherKey: string) => [
  `INSERT OR IGNORE INTO optouts (teacher_key, created_at) VALUES ('${teacherKey}', '${today()}');`,
  `DELETE FROM votes WHERE teacher_key = '${teacherKey}';`,
  `DELETE FROM bursts WHERE teacher_key = '${teacherKey}';`,
];
/** SQL to allow votes again. The deleted votes stay deleted. */
export const undoOptOutSql = (teacherKey: string) => [`DELETE FROM optouts WHERE teacher_key = '${teacherKey}';`];
