// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { PHOTO_MAX_AGE, cachedPhotoUrl, clearPhotoCache, isFresh, readStored, writeStored } from '@/lib/photo-cache';
import { loadPhotoIndex } from '@/features/people/photos';

const DAY = 24 * 60 * 60_000;

describe('photo cache', () => {
  beforeEach(() => localStorage.clear());

  it('keeps things for up to 7 days', () => {
    const now = Date.now();
    expect(PHOTO_MAX_AGE).toBe(7 * DAY);
    expect(isFresh(now - 6 * DAY, now)).toBe(true);
    expect(isFresh(now - 7 * DAY, now)).toBe(false);
    expect(isFresh(undefined, now)).toBe(false);
    expect(isFresh(now + DAY, now)).toBe(false); // clock moved back: don't trust it
  });

  it('stores lists with a date and forgets them when stale or cleared', async () => {
    await writeStored('index:123', { 'elev:1': 'https://www.lectio.dk/lectio/123/GetImage.aspx?pictureid=9' });
    expect(await readStored('index:123')).toEqual({ 'elev:1': 'https://www.lectio.dk/lectio/123/GetImage.aspx?pictureid=9' });

    localStorage.setItem('lx:photos:index:old', JSON.stringify({ savedAt: Date.now() - 8 * DAY, value: { a: 'b' } }));
    expect(await readStored('index:old')).toBeNull();

    localStorage.setItem('lx:favorites', '[]');
    await clearPhotoCache();
    expect(await readStored('index:123')).toBeNull();
    expect(localStorage.getItem('lx:photos:index:old')).toBeNull();
    expect(localStorage.getItem('lx:favorites')).toBe('[]'); // only photo data goes
  });

  it('uses the stored school photo list without asking Lectio', async () => {
    await writeStored('index:123', { 'laerer:7': 'https://www.lectio.dk/lectio/123/GetImage.aspx?pictureid=1' });
    const index = await loadPhotoIndex('123'); // would throw if it tried to fetch
    expect(index.get('laerer:7')).toBe('https://www.lectio.dk/lectio/123/GetImage.aspx?pictureid=1');
  });

  it('leaves other URLs alone', async () => {
    expect(await cachedPhotoUrl('/lectio/img/defaultfoto.jpg')).toBe('/lectio/img/defaultfoto.jpg');
  });
});
