// YouTube and Vimeo videos in an iBog, played in the reader. Many books use
// Vimeo videos that may only be embedded on the publisher's own sites: Vimeo
// checks the address of the page around the player (the Referer). The reader
// is an extension page, so allowVideoFrames tells the browser to send the
// book's address instead, for the player frames our own pages open.

import { extApi, isExtension } from '@/lib/storage';

export interface BookVideo {
  site: 'youtube' | 'vimeo';
  id: string;
  /** The player, ready to start playing. */
  player: string;
  /** The video on its own site. */
  watch: string;
}

const PLAYER_HOSTS = ['player.vimeo.com', 'www.youtube-nocookie.com'];
export const VIDEO_ORIGINS = PLAYER_HOSTS.map((h) => `https://${h}/*`);

function parse(href: string): URL | null {
  try {
    const url = new URL(href.replace(/&amp;/g, '&'), 'https://x.invalid/');
    return /^https?:$/.test(url.protocol) && url.hostname !== 'x.invalid' ? url : null;
  } catch {
    return null;
  }
}

/** Seconds from YouTube's t=1m30s / t=90 / start=90. */
function seconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

function fromUrl(url: URL): BookVideo | null {
  const host = url.hostname.replace(/^(www|m)\./, '').toLowerCase();
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? url.pathname.slice(1).split('/')[0] : url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/)?.[1];
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const start = seconds(url.searchParams.get('start') || url.searchParams.get('t'));
    const params = new URLSearchParams({ autoplay: '1', rel: '0', ...(start ? { start: String(start) } : {}) });
    return { site: 'youtube', id, player: `https://www.youtube-nocookie.com/embed/${id}?${params}`, watch: `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}` };
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    // vimeo.com/123, vimeo.com/123/<hash>, vimeo.com/channels/x/123, player.vimeo.com/video/123?h=<hash>
    const parts = url.pathname.split('/').filter(Boolean);
    const at = parts.findIndex((p) => /^\d{4,12}$/.test(p));
    if (at < 0) return null;
    const id = parts[at];
    const hash = url.searchParams.get('h') || (/^[\da-f]{6,20}$/i.test(parts[at + 1] || '') ? parts[at + 1] : '');
    const params = new URLSearchParams({ autoplay: '1', dnt: '1', ...(hash ? { h: hash } : {}) });
    return { site: 'vimeo', id, player: `https://player.vimeo.com/video/${id}?${params}${url.hash.startsWith('#t=') ? url.hash : ''}`, watch: `https://vimeo.com/${id}${hash ? `/${hash}` : ''}` };
  }
  return null;
}

/**
 * The video behind a book's embed element: the player in the book's own embed
 * code (which may carry Vimeo's key for unlisted videos), else its address.
 */
export function videoFor(url: string, template = ''): BookVideo | null {
  const src = /<iframe\b[^>]*\bsrc="([^"]+)"/i.exec(template)?.[1];
  const fromTemplate = src ? parse(src) : null;
  const fromLink = parse(url);
  const a = fromTemplate && fromUrl(fromTemplate);
  const b = fromLink && fromUrl(fromLink);
  // The address may carry the key when the embed code doesn't.
  if (a && b && a.site === 'vimeo' && a.id === b.id && !a.player.includes('h=') && b.player.includes('h=')) return b;
  return a || b;
}

// ---------------------------------------------------------------- referrer

const RULE_ID = 2;

/** Asks for the players' hosts. Must be called in a click handler, before any await. */
export function requestVideoAccess(): Promise<boolean> {
  if (!isExtension) return Promise.resolve(true);
  try {
    return Promise.resolve(extApi.permissions.request({ origins: VIDEO_ORIGINS })).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

/** Players opened by our own pages are told they sit on `bookHost`. */
export async function allowVideoFrames(bookHost: string): Promise<void> {
  const dnr = isExtension ? (extApi as any).declarativeNetRequest : null;
  if (!dnr || !/^[a-z0-9.-]+$/i.test(bookHost)) return;
  const self = new URL(extApi.runtime.getURL('/')).hostname;
  try {
    await dnr.updateSessionRules({
      removeRuleIds: [RULE_ID],
      addRules: [
        {
          id: RULE_ID,
          priority: 1,
          action: { type: 'modifyHeaders', requestHeaders: [{ header: 'referer', operation: 'set', value: `https://${bookHost}/` }] },
          condition: { requestDomains: PLAYER_HOSTS, initiatorDomains: [self], resourceTypes: ['sub_frame'] },
        },
      ],
    });
  } catch (e) {
    console.warn('Lectiomizer: kunne ikke gøre videoen klar', e);
  }
}
