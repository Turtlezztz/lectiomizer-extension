// Pictures kept on Lectio, in the phone app. The extension shows them by their
// address: the browser sends the student's Lectio cookies along. A phone's web
// view doesn't send cookies to another site, and a request made that way also
// goes round the session gate – so there the picture is downloaded with the
// student's session (fetchFile) and shown from a blob URL instead.
import { useEffect, useState } from 'react';
import { fetchFile, isFixtureMode } from '@/lib/lectio/client';
import { isMobile } from '@/lib/platform';

const LECTIO_URL = /^https:\/\/(www\.)?lectio\.dk\//i;
/** The attribute a Lectio picture's address waits in until it has been downloaded. */
export const LECTIO_SRC = 'data-lectio-src';

/**
 * This build can't show the address as it is: it must be downloaded first. Not with the
 * captured pages of the dev harness, which has no session and no pictures to download.
 */
export const needsDownload = (url: string | null | undefined): url is string => isMobile && !!url && LECTIO_URL.test(url) && !isFixtureMode();

/**
 * What to put in `src` for a picture that may be kept on Lectio. The address itself in
 * the extension (and for other sites); in the phone app a blob URL once it is
 * downloaded, null until then and if it fails.
 */
export function useLectioSrc(url: string | null | undefined): string | null {
  const [loaded, setLoaded] = useState<{ for: string; src: string } | null>(null);
  const download = needsDownload(url);
  useEffect(() => {
    if (!download || !url) return;
    const abort = new AbortController();
    let made: string | null = null;
    fetchFile(url, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        made = URL.createObjectURL(blob);
        setLoaded({ for: url, src: made });
      },
      () => {},
    );
    return () => {
      abort.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [url, download]);
  if (!url) return null;
  if (!download) return url;
  return loaded?.for === url ? loaded.src : null;
}

/**
 * Sanitised markup for the phone app: a Lectio picture's address moves from `src` to
 * data-lectio-src, so the web view doesn't ask for it without the session.
 * loadLectioImages() fills the pictures in. Unchanged in the extension.
 */
export function deferLectioImages(html: string): string {
  if (!isMobile || isFixtureMode() || !/<img/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let moved = false;
  for (const img of Array.from(doc.body.querySelectorAll('img[src]'))) {
    const src = img.getAttribute('src')!;
    if (!LECTIO_URL.test(src)) continue;
    img.setAttribute(LECTIO_SRC, src);
    img.removeAttribute('src');
    moved = true;
  }
  return moved ? doc.body.innerHTML : html;
}

/**
 * Downloads the pictures waiting in `root` (see deferLectioImages) and shows them.
 * Returns the clean-up: stop, and free the blob URLs.
 */
export function loadLectioImages(root: Element): () => void {
  if (!isMobile) return () => {};
  const abort = new AbortController();
  const made: string[] = [];
  for (const img of Array.from(root.querySelectorAll<HTMLImageElement>(`img[${LECTIO_SRC}]`))) {
    if (img.getAttribute('src')) continue;
    fetchFile(img.getAttribute(LECTIO_SRC)!, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        const src = URL.createObjectURL(blob);
        made.push(src);
        img.src = src;
      },
      () => {},
    );
  }
  return () => {
    abort.abort();
    made.forEach((src) => URL.revokeObjectURL(src));
  };
}

/** Editor markup without the blob URLs loadLectioImages put in: what the document is, whatever has loaded. */
export const withoutBlobSrc = (html: string) => (isMobile ? html.replace(/\ssrc="blob:[^"]*"/g, '') : html);
