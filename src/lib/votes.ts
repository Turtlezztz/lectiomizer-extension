// Client for the ratings server (server/), for teachers and rooms. Only the student's own
// school id, the teacher's laererid (or the room's id) and the student's elevid are sent; the
// server hashes them at once. On by default, but nothing is sent until the
// browser has granted the host permission, which is asked for in a click.
import { extApi, isExtension } from './storage';
import { VOTES_API, VOTES_ORIGINS } from './votes-host';

export { VOTES_ORIGINS };
/** Firefox's built-in data consent: the elev-id is an identifying number. */
export const VOTES_DATA = ['personallyIdentifyingInfo'];
/**
 * Sent as X-Lectiomizer-Key. Built in from WXT_VOTES_KEY (.env, not in git). It ships inside the
 * extension, so it's only a speed bump against casual scripts, not authentication.
 */
const CLIENT_KEY: string = (import.meta.env.WXT_VOTES_KEY || '').trim();

export type VoteValue = -1 | 0 | 1;
/** A teacher's score is only shown once this many students have voted (the server decides). Rooms show it at once. */
export const MIN_VOTES = 5;
/**
 * score = 👍 minus 👎 (can be negative), or null while fewer than MIN_VOTES
 * have voted. myVote is the student's own vote.
 */
export type Tally = { optedOut: true } | { score: number | null; myVote: VoteValue };

/** What is rated. Rooms work like teachers, but can't opt out. */
export type VoteKind = 'teacher' | 'room';

export interface VoteIds {
  schoolId: string;
  /** The teacher's laererid, or the room's id when kind is 'room'. */
  teacherId: string;
  studentId: string;
  kind?: VoteKind;
}

/** The request body: the id goes in teacherId or roomId. */
const idsBody = ({ schoolId, teacherId, studentId, kind }: VoteIds) => (kind === 'room' ? { schoolId, roomId: teacherId, studentId } : { schoolId, teacherId, studentId });

const isVote = (v: unknown): v is VoteValue => v === -1 || v === 0 || v === 1;

/** The server's answer as a Tally, or null when it isn't one. */
export function parseTally(json: unknown): Tally | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  if (o.optedOut === true) return { optedOut: true };
  if (!isVote(o.myVote)) return null;
  if (o.score === null || Number.isInteger(o.score)) return { score: o.score as number | null, myVote: o.myVote };
  return null;
}

/**
 * The tally as it will look once `value` is the student's vote (for showing the
 * click at once). A hidden score stays hidden until the server answers.
 */
export function applyVote(tally: Tally, value: VoteValue): Tally {
  if ('optedOut' in tally) return tally;
  return { score: tally.score === null ? null : tally.score - tally.myVote + value, myVote: value };
}

const ID = /^\d{1,15}$/;
export const validIds = (ids: Partial<VoteIds>): ids is VoteIds => /^\d{1,6}$/.test(ids.schoolId ?? '') && ID.test(ids.teacherId ?? '') && ID.test(ids.studentId ?? '');

const request = (method: 'PUT' | 'POST', path: string, body: object) =>
  // ?hidden=1: this version understands score: null (older ones get 0 instead).
  fetch(`${VOTES_API}${path}?hidden=1`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Lectiomizer-Key': CLIENT_KEY },
    body: JSON.stringify(body),
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(10_000),
  });

async function call(method: 'PUT' | 'POST', path: string, body: object): Promise<Tally> {
  const response = await request(method, path, body);
  // 403 with { optedOut: true } is an answer too (a vote on a teacher who opted out).
  const tally = parseTally(await response.json().catch(() => null));
  if (!tally || (!response.ok && !('optedOut' in tally))) throw new Error(`Bedømmelser: ${response.status}`);
  return tally;
}

/** POST, so the ids never end up in a URL. */
export const fetchTally = (ids: VoteIds) => call('POST', '/v1/tally', idsBody(ids));
/** Most teachers per fetchTallies call (the server's limit). */
export const TALLIES_PER_CALL = 48;

/** Several teachers' (or rooms') tallies in one call (the lists), keyed by id. Malformed answers are left out. */
export async function fetchTallies({ schoolId, studentId, kind }: Omit<VoteIds, 'teacherId'>, teacherIds: string[]): Promise<Record<string, Tally>> {
  const response = await request('POST', '/v1/tallies', kind === 'room' ? { schoolId, studentId, roomIds: teacherIds } : { schoolId, studentId, teacherIds });
  const json = (await response.json().catch(() => null)) as { tallies?: Record<string, unknown> } | null;
  if (!response.ok || !json?.tallies || typeof json.tallies !== 'object') throw new Error(`Bedømmelser: ${response.status}`);
  const out: Record<string, Tally> = {};
  for (const id of teacherIds) {
    const tally = parseTally(json.tallies[id]);
    if (tally) out[id] = tally;
  }
  return out;
}

/** 0 removes the vote. Answers with the new tally. */
export const castVote = (ids: VoteIds, value: VoteValue) => call('PUT', '/v1/vote', { ...idsBody(ids), value });

/** Whether the browser lets the extension reach the server (and, in Firefox, send the elev-id). */
export async function hasVotesPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.contains({ origins: VOTES_ORIGINS, data_collection: VOTES_DATA });
  } catch {
    try {
      return await extApi.permissions.contains({ origins: VOTES_ORIGINS });
    } catch {
      return false;
    }
  }
}

/** Host permission (and Firefox data consent). Must run in a click handler. */
export async function requestVotesPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.request({ origins: VOTES_ORIGINS, data_collection: VOTES_DATA });
  } catch {
    // Chrome, and Firefox without built-in data consent, don't know data_collection.
    try {
      return await extApi.permissions.request({ origins: VOTES_ORIGINS });
    } catch {
      return false;
    }
  }
}
