// "Nyt i Lectiomizer": after an update the app shows the release notes of every version since the
// one the student had. The background stores that previous version (PENDING_KEY) when the browser
// updates the extension; the notes are the "## Nyt" section of the GitHub releases, which
// scripts/release.mjs copies from CHANGELOG.md.
import { http } from '@/lib/http';

export const REPO = 'Turtlezztz/lectiomizer-extension';
export const RELEASES_URL = `https://github.com/${REPO}/releases`;
export const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=50`;

/** The version the student had before the last update, until they have seen what's new. */
export const PENDING_KEY = 'whatsNew:since';

/** At most this many versions in the dialog (a Chrome Web Store copy can skip several). */
const MAX_VERSIONS = 10;

export interface ReleaseNotes {
  version: string;
  date: string | null;
  changes: string[];
}

interface GitHubRelease {
  tag_name: string;
  body?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
}

/** -1, 0 or 1, comparing dotted numeric versions ("2.2.10" > "2.2.9"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/**
 * The bullet points under "## Nyt" in a release body. The commit list and install guide after it are
 * left out, and so are releases from before CHANGELOG.md, whose only notes are English commit subjects.
 */
export function changesOf(body: string): string[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^##\s+nyt\s*$/i.test(l.trim()));
  if (start < 0) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line.trim())) break;
    const m = /^\s*[-*]\s+(.+)$/.exec(line);
    if (m) out.push(m[1].trim());
  }
  return out;
}

/** Notes for the versions after `since` up to and including `current`, newest first. */
export function notesBetween(releases: GitHubRelease[], since: string, current: string): ReleaseNotes[] {
  return releases
    .filter((r) => !r.draft && !r.prerelease && /^v?\d/.test(r.tag_name))
    .map((r) => ({ version: r.tag_name.replace(/^v/, ''), date: r.published_at ?? null, changes: changesOf(r.body ?? '') }))
    .filter((r) => r.changes.length && compareVersions(r.version, since) > 0 && compareVersions(r.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
    .slice(0, MAX_VERSIONS);
}

export async function fetchNotes(since: string, current: string): Promise<ReleaseNotes[]> {
  const res = await http(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub svarede ${res.status}`);
  return notesBetween((await res.json()) as GitHubRelease[], since, current);
}
