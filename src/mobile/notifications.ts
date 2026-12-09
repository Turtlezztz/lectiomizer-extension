// System notifications for what a check finds (lib/sync/check.ts), in place of the
// extension's `notifications` API. The phone app only checks while it is open, so these
// are shown while the student is in the app (capacitor.config.ts lets iOS do that) and
// stay in the phone's notification list until they are read.
import { LocalNotifications } from '@capacitor/local-notifications';
import { appRoute } from '@/lib/lectio/paths';
import { markRead, noticeFor } from '@/lib/sync/check';
import type { Notice } from '@/lib/sync/store';
import { SUMMARY, toShow } from './notice-list';
import { nativePlatform } from './plugins';

const CHANNEL = 'lectio';
/** Where the bell opens, as the extension's summary notification does. */
const BELL_ROUTE = '/?notifications=1';

let channelMade = false;
async function ensureChannel() {
  if (channelMade || nativePlatform !== 'android') return;
  channelMade = true;
  // Default importance: in the notification shade with a sound, no banner over the app the student is already in.
  await LocalNotifications.createChannel({ id: CHANNEL, name: 'Nyt fra Lectio', description: 'Aflyste moduler, beskeder, opgaver og karakterer', importance: 3 }).catch(() => {});
}

/**
 * Ask for permission to notify, if the student hasn't answered yet. Never at start-up:
 * the first time there is something to show (below), or when they turn system
 * notifications on in Indstillinger (service.ts), so the question has a reason.
 */
export async function allowNotifications(): Promise<boolean> {
  try {
    let { display } = await LocalNotifications.checkPermissions();
    if (display === 'prompt' || display === 'prompt-with-rationale') ({ display } = await LocalNotifications.requestPermissions());
    return display === 'granted';
  } catch {
    return false;
  }
}

/** check.ts's presenter: it has already looked at the student's preference and Stilletimer. */
export async function showNotices(notices: Notice[]): Promise<void> {
  if (!notices.length || !(await allowNotifications())) return;
  await ensureChannel();
  await LocalNotifications.schedule({
    notifications: toShow(notices).map(({ id, title, body, notice }) => ({ id, title, body, extra: { notice }, ...(nativePlatform === 'android' ? { channelId: CHANNEL } : {}) })),
  });
}

/** A tapped notification opens what it is about, like a click on the extension's. */
export async function listenForTaps(navigate: (route: string) => void): Promise<void> {
  await LocalNotifications.addListener('localNotificationActionPerformed', async ({ notification }) => {
    const id: unknown = notification.extra?.notice;
    if (typeof id !== 'string' || id === SUMMARY) return navigate(BELL_ROUTE);
    const notice = await noticeFor(`lx:${id}`).catch(() => null);
    if (notice) await markRead([notice.id]).catch(() => {});
    navigate((notice && appRoute(notice.item?.href || notice.lesson?.href)) || BELL_ROUTE);
  });
}
