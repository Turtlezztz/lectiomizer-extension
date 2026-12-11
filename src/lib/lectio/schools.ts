import { ORIGIN, lectioFetch } from './client';
import { isMobile } from '../platform';
import type { School } from '../settings';

/** Public list of schools on login_list.aspx. */
export async function fetchSchools(): Promise<School[]> {
  const url = `${ORIGIN}/lectio/login_list.aspx?showall=1`;
  // The phone app's HTTP client can't leave the student's cookies out, so there the
  // request takes its turn at the session gate like every other request to Lectio.
  const res = isMobile ? await lectioFetch(url) : await fetch(url, { credentials: 'omit' });
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  const seen = new Set<string>();
  return Array.from(doc.querySelectorAll('a[href]'))
    .map((a) => {
      const m = (a.getAttribute('href') || '').match(/\/lectio\/(\d+)\//);
      return m ? { id: m[1], name: (a.textContent || '').replace(/\s+/g, ' ').trim() } : null;
    })
    .filter((s): s is School => !!s && !!s.name && !seen.has(s.id) && !!seen.add(s.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'da'));
}
