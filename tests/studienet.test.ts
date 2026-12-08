import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstStudienetQuery, searchStudienet, studienetCategory, studienetQuery, studienetSearchUrl } from '@/lib/studienet';

describe('studienetQuery', () => {
  it('keeps what the module is about', () => {
    expect(studienetQuery('Den franske revolution')).toBe('Den franske revolution');
    expect(studienetQuery('Modul 3: Den franske revolution')).toBe('Den franske revolution');
    expect(studienetQuery('Opgave om Romantikken')).toBe('Romantikken');
    expect(studienetQuery('Analyse af novellen Pigen med svovlstikkerne')).toBe('Analyse af novellen Pigen med svovlstikkerne');
    expect(studienetQuery('Andengradspolynomier (fortsat) 12/3')).toBe('Andengradspolynomier');
  });

  it('skips titles that only say what kind of module it is', () => {
    for (const t of ['Modul 3', 'Prøve', 'Lektiecafé', 'Skriftlig aflevering 2', 'Intro til forløbet', 'Dansk', 'Kapitel II', '', null]) {
      expect(studienetQuery(t), String(t)).toBeNull();
    }
  });

  it('drops the hold from the title', () => {
    expect(studienetQuery('3a Hi', ['3a Hi'])).toBeNull();
    expect(studienetQuery('3a Hi – Kolde krig', ['3a Hi'])).toBe('Kolde krig');
  });

  it('takes the first topic that makes a search', () => {
    expect(firstStudienetQuery(['Modul 4', null, 'Vikingetiden'])).toBe('Vikingetiden');
    expect(firstStudienetQuery(['Prøve', 'Opsamling'])).toBeNull();
  });
});

describe('studienetCategory', () => {
  it('maps holds and subject names to studienet subjects', () => {
    expect(studienetCategory('3a Hi')).toBe(13);
    expect(studienetCategory('1x Ma A')).toBe(17);
    expect(studienetCategory('Matematik A')).toBe(17);
    expect(studienetCategory('Biologi')).toBe(2);
    expect(studienetCategory('Ukendt hold', 'Samfundsfag B')).toBe(21);
    expect(studienetCategory('Fra sprog til tekst')).toBeNull();
    expect(studienetCategory()).toBeNull();
  });
});

describe('searchStudienet', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the search results', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({
      bucket: {
        total: 232,
        results: [
          { title: 'Fotosyntese', uri: '/fotosyntese-respiration/fotosyntese', category: 'Bioteknologi', productType: 'Kompendium', type: 'WebbookPage', description: 'Om <b>fotosyntese</b>' },
          { title: 'Fotosyntese', uri: '/fotosyntese-respiration/fotosyntese', category: 'Bioteknologi', productType: 'Kompendium' },
          { title: 'Sygepleje modul 5', uri: '/x', category: 'Andre fag', productType: null, type: 'Paper' },
          { title: 'SRP om fotosyntese', uri: '/srp-fotosyntese', category: 'SRP', productType: null, type: 'Paper' },
        ],
      },
    })));
    vi.stubGlobal('fetch', fetchMock);
    const r = await searchStudienet('fotosyntese', null);
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.studienet.dk/api/content/s?q=fotosyntese');
    expect(r.total).toBe(232);
    expect(r.articles).toEqual([
      { title: 'Fotosyntese', url: 'https://www.studienet.dk/fotosyntese-respiration/fotosyntese', kind: 'Kompendium', subject: 'Bioteknologi', description: 'Om fotosyntese' },
      { title: 'SRP om fotosyntese', url: 'https://www.studienet.dk/srp-fotosyntese', kind: 'Opgave', subject: 'SRP', description: '' },
    ]);
    expect(r.searchUrl).toBe('https://www.studienet.dk/s?q=fotosyntese');
  });

  it('filters on the subject', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response('{"bucket":{"results":[],"total":0}}'));
    vi.stubGlobal('fetch', fetchMock);
    await searchStudienet('den kolde krig', 13);
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.studienet.dk/api/content/s?q=den+kolde+krig&category=13');
    expect(studienetSearchUrl('den kolde krig', 13)).toBe('https://www.studienet.dk/s?q=den+kolde+krig&category=13');
  });
});
