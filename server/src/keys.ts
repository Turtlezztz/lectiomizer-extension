// The only place raw ids meet the pepper. Everything stored is one of these
// hashes; the raw schoolId, laererid and elevid are dropped right after.
// Web Crypto, so the same code runs in the Worker and in Node (opt-out script, tests).

const encoder = new TextEncoder();
const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(pepper: string) {
  let key = keyCache.get(pepper);
  if (!key) keyCache.set(pepper, (key = crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])));
  return key;
}

const toHex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function hmac(pepper: string, message: string): Promise<string> {
  return toHex(await crypto.subtle.sign('HMAC', await hmacKey(pepper), encoder.encode(message)));
}

/** HMAC-SHA256(PEPPER, "teacher:" + schoolId + ":" + laererid) as hex. */
export const teacherKey = (pepper: string, schoolId: string, teacherId: string) => hmac(pepper, `teacher:${schoolId}:${teacherId}`);

/** HMAC-SHA256(PEPPER, "room:" + schoolId + ":" + lokale id) as hex. Rooms share the votes table with teachers. */
export const roomKey = (pepper: string, schoolId: string, roomId: string) => hmac(pepper, `room:${schoolId}:${roomId}`);

/**
 * HMAC-SHA256(PEPPER, "voter:" + schoolId + ":" + elevid + ":" + teacherKey) as hex.
 * Per teacher (or room), so one student's votes on different teachers can't be linked.
 */
export const voterKey = (pepper: string, schoolId: string, studentId: string, tKey: string) => hmac(pepper, `voter:${schoolId}:${studentId}:${tKey}`);

/** Compares two strings in time that doesn't depend on where they differ. */
export function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
