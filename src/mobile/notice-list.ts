// What the phone shows for a check's new notices. Apart from notifications.ts so it
// can be tested without the plugins.
import { noticeBody, noticeTitle } from '@/lib/sync/notice';
import type { Notice } from '@/lib/sync/store';

/** Stands for "several new things" where a notice id would be. */
export const SUMMARY = 'summary';

/** A notification id for a notice: the plugin wants a number that fits a Java int. */
export function notificationId(noticeId: string): number {
  let hash = 0;
  for (let i = 0; i < noticeId.length; i++) hash = (Math.imul(hash, 31) + noticeId.charCodeAt(i)) | 0;
  return Math.abs(hash) % 2_000_000_000 || 1;
}

export interface ShownNotice {
  id: number;
  title: string;
  body: string;
  /** The notice it is about, or SUMMARY. */
  notice: string;
}

/** What to show for new notices: one each, or one summary when there are many (as in check.ts). */
export function toShow(notices: Notice[]): ShownNotice[] {
  if (notices.length > 3) {
    return [{ id: notificationId(SUMMARY), title: `${notices.length} nye ting i Lectio`, body: notices.slice(0, 3).map((n) => noticeTitle(n)).join('\n'), notice: SUMMARY }];
  }
  return notices.map((n) => ({ id: notificationId(n.id), title: noticeTitle(n), body: noticeBody(n) || 'Lectiomizer', notice: n.id }));
}
