// Strict input checks. Lectio's ids are plain digits.

export const SCHOOL_ID = /^\d{1,6}$/;
export const PERSON_ID = /^\d{1,15}$/;

export interface Ids {
  schoolId: string;
  teacherId: string;
  studentId: string;
}
export type VoteValue = -1 | 0 | 1;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The three ids from a request body, or null when any is missing or malformed. Extra keys are rejected. */
export function parseIds(body: unknown, extra: string[] = []): Ids | null {
  if (!isObject(body)) return null;
  const allowed = new Set(['schoolId', 'teacherId', 'studentId', ...extra]);
  if (Object.keys(body).some((k) => !allowed.has(k))) return null;
  const { schoolId, teacherId, studentId } = body;
  if (typeof schoolId !== 'string' || !SCHOOL_ID.test(schoolId)) return null;
  if (typeof teacherId !== 'string' || !PERSON_ID.test(teacherId)) return null;
  if (typeof studentId !== 'string' || !PERSON_ID.test(studentId)) return null;
  return { schoolId, teacherId, studentId };
}

export function parseVote(body: unknown): (Ids & { value: VoteValue }) | null {
  const ids = parseIds(body, ['value']);
  if (!ids) return null;
  const value = (body as Record<string, unknown>).value;
  if (value !== 1 && value !== -1 && value !== 0) return null;
  return { ...ids, value };
}
