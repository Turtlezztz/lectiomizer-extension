// The phone app's side of src/lib/platform.ts: what shared code asks the platform for.
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { lectioAlone } from '@/lib/lectio/client';
import type { PlatformHost } from '@/lib/platform';
import { bytesToBase64 } from './http';
import { WebSession } from './plugins';
import { cookieDomainsFor, endedSignedIn, isLectioAddress, linkKind, loginFinishPattern, schoolOf } from './urls';

/**
 * Tell the app to look again, as when the student comes back to the extension's tab:
 * the session check (SessionGate in src/app/App.tsx listens for `focus` and
 * `visibilitychange`) and every stale query (TanStack Query refetches on
 * `visibilitychange`). Sent after an in-app browser closes and when the app resumes.
 */
export function lookAgain() {
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  window.dispatchEvent(new Event('focus'));
}

/** The in-app browser. Only one can be showing; a second request while one is up is dropped. */
async function browse(options: Parameters<typeof WebSession.open>[0]): Promise<{ finished: boolean; url: string }> {
  const show = () => WebSession.open(options);
  try {
    // On Lectio the browser uses the student's session cookies like a request of ours would,
    // so the app's own requests wait until it closes (the session gate, lib/lectio/client.ts).
    return isLectioAddress(options.url) ? await lectioAlone(show) : await show();
  } catch (error) {
    console.warn('Lectiomizer: kunne ikke åbne siden', error);
    return { finished: false, url: '' };
  }
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'fil';

export function createHost(send: PlatformHost['send'], { onLogin }: { onLogin?: () => void } = {}): PlatformHost {
  return {
    async openUrl(url) {
      const kind = linkKind(url, location.href);
      if (kind === 'app' || kind === 'leave') return;
      const target = new URL(url, location.href).href;
      if (kind === 'system') {
        // A navigation out of the app: both shells hand it to the system instead of loading it
        // (@capacitor/ios WebViewDelegationHandler decidePolicyFor, @capacitor/android Bridge.launchIntent).
        window.location.href = target;
        return;
      }
      const cookieDomains = cookieDomainsFor(target);
      await browse({ url: target, ...(cookieDomains.length ? { cookieDomains } : {}) });
      // The student may have logged in, handed something in or signed in to ibog.dk in there.
      if (cookieDomains.length) lookAgain();
    },

    async login(url) {
      const school = schoolOf(url);
      const result = await browse({ url, title: 'Log ind på Lectio', finishPattern: loginFinishPattern(school), cookieDomains: ['lectio.dk'] });
      lookAgain();
      const signedIn = result.finished || endedSignedIn(result.url, school);
      if (signedIn) onLogin?.();
      return signedIn;
    },

    async saveFile(file, filename) {
      // The share sheet takes a file on disk: one at a time in the cache folder, which the
      // phone may empty and FileProvider may share from on Android (android/…/file_paths.xml).
      await Filesystem.rmdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => {});
      const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      const { uri } = await Filesystem.writeFile({ path: `share/${safeName(filename)}`, data, directory: Directory.Cache, recursive: true });
      try {
        await Share.share({ files: [uri], dialogTitle: filename });
      } catch (error) {
        // Closing the sheet without choosing anything is not a failure.
        if (!/cancel/i.test((error as Error)?.message || '')) throw error;
      }
    },

    haptic(kind) {
      const done =
        kind === 'selection' ? Haptics.impact({ style: ImpactStyle.Light }) : Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning });
      done.catch(() => {}); // a phone without a haptic engine
    },

    send,
  };
}
