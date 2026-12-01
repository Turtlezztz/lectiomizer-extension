// "Bedøm Lectiomizer": a one-time ask to review the extension, two days after it was installed.
// Only the copy installed from the Chrome Web Store asks (checked by extension id), so Firefox,
// Safari and unpacked dev builds never show it.

export const CHROME_STORE_ID = 'bcjodfpidkofibnfmdobgdmgdelekhdc';
export const REVIEW_URL = `https://chromewebstore.google.com/detail/lectiomizer/${CHROME_STORE_ID}/reviews`;

/** When the extension was installed (ms). The background sets it; older installs get it on their next update. */
export const INSTALLED_KEY = 'rate:installedAt';
/** The student's answer: 'done' (rated or declined) never asks again; a number snoozes until then. */
export const ANSWER_KEY = 'rate:answer';

export const DAY = 24 * 60 * 60 * 1000;
export const ASK_AFTER = 2 * DAY;
export const SNOOZE = 14 * DAY;

export type Answer = 'done' | number | null;

export function shouldAsk(installedAt: number | null, answer: Answer, now: number): boolean {
  if (installedAt == null || answer === 'done') return false;
  if (typeof answer === 'number') return now >= answer;
  return now - installedAt >= ASK_AFTER;
}
