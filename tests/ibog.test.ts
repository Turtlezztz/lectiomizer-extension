// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { flattenToc, originFor, toBook, toToc } from '@/lib/ibog/client';
import { bookPageId, sanitizeBookHtml, toBlocks, toReaderPage } from '@/lib/ibog/render';
import { searchBooks, subjectsOf } from '@/lib/ibog/shelf';
import { markedText, noteHtml, noteText, toHighlight, toHit, type Highlight } from '@/lib/ibog/services';
import { locate, markHighlights, readSelection, unmarkAll } from '@/lib/ibog/anchor';
import { chunks } from '@/features/books/speech';
import { cleanSettings, DEFAULT_SETTINGS } from '@/features/books/ibog';

const HOST = 'matahtx.systime.dk';

const pub = (over: Record<string, unknown> = {}) => ({
  uid: 1,
  title: 'MAT A htx',
  url: `https://${HOST}/`,
  coverImageUrl: 'https://frontpage-images-production.systime.dk/generated/1/300px.webp',
  displaySubjects: ['Matematik'],
  publishers: ['Systime'],
  categoriesNames: ['Grundbog'],
  categoriesLevels: ['A'],
  educations: ['HTX'],
  isbn: '9788743331117',
  publishedTstamp: 1,
  ...over,
});

describe('the bookshelf', () => {
  it('reads a publication from ibog.dk', () => {
    expect(toBook(pub())).toMatchObject({ id: 1, title: 'MAT A htx', host: HOST, url: `https://${HOST}/`, subjects: ['Matematik'], levels: ['A'], publisher: 'Systime' });
    expect(toBook(pub({ url: 'http://x.systime.dk/' }))).toBeNull();
    expect(toBook(pub({ url: 'ikke en adresse' }))).toBeNull();
  });

  it('finds books by every word, ignoring case and accents, favourites first', () => {
    const books = [
      toBook(pub({ uid: 1, title: 'Biologi i udvikling', url: 'https://bio.ibog.nucleus.dk/', displaySubjects: ['Biologi'] }))!,
      toBook(pub({ uid: 2, title: 'Den eksistentielle virkelighed', url: 'https://eks.systime.dk/', displaySubjects: ['Dansk', 'Filosofi'] }))!,
      toBook(pub({ uid: 3, title: 'MAT A htx', url: `https://${HOST}/` }))!,
    ];
    expect(searchBooks(books, 'filosofi').map((b) => b.id)).toEqual([2]);
    expect(searchBooks(books, 'EKSISTENTIELLE dansk').map((b) => b.id)).toEqual([2]);
    expect(searchBooks(books, 'a-niveau').map((b) => b.id)).toEqual([1, 2, 3]);
    expect(searchBooks(books, '', [HOST]).map((b) => b.id)).toEqual([3, 1, 2]);
    expect(searchBooks(books, '', [], 'Biologi').map((b) => b.id)).toEqual([1]);
    expect(subjectsOf(books)).toEqual(['Biologi', 'Dansk', 'Filosofi', 'Matematik']);
  });

  it('knows which permission covers a book', () => {
    expect(originFor(HOST)).toBe('https://*.systime.dk/*');
    expect(originFor('biologiiudvikling.ibog.nucleus.dk')).toBe('https://*.nucleus.dk/*');
    expect(originFor('ibog.dk')).toBe('https://ibog.dk/*');
    expect(originFor('bog.ukendt-forlag.dk')).toBe('https://bog.ukendt-forlag.dk/*');
  });
});

describe('a book', () => {
  it('turns the navigation into a table of contents in reading order', () => {
    const toc = toToc([
      { uid: 10, title: 'Kapitel 1', children: [{ uid: 11, title: 'Afsnit', accessGranted: false }] },
      { uid: 12, title: 'Skjult', nav_hide: 1 },
      { uid: 13, title: 'Kapitel 2' },
    ]);
    expect(flattenToc(toc).map((n) => [n.id, n.locked])).toEqual([
      [10, false],
      [11, true],
      [13, false],
    ]);
  });

  it('keeps links to the same book inside the reader', () => {
    expect(bookPageId('/?id=128', HOST)).toBe(128);
    expect(bookPageId(`https://${HOST}/?id=5#c1`, HOST)).toBe(5);
    expect(bookPageId('https://andenbog.systime.dk/?id=5', HOST)).toBeNull();
    expect(bookPageId('/fileadmin/x.pdf', HOST)).toBeNull();
  });
});

describe('a page', () => {
  it('rebuilds the HTML from an allow list', () => {
    const html = sanitizeBookHtml(
      '<p onclick="x()">Se <a href="/?id=7">afsnit 7</a>, <a href="https://da.wikipedia.org/">Wikipedia</a> og <a href="#top">top</a>.<script>alert(1)</script></p>' +
        '<p class="math-display"><img class="tx-gt3math-display" src="/typo3temp/gt3math/a.svg" alt="\\alpha"></p>' +
        '<p>Lad <img class="tx-gt3math-inline offset" style="vertical-align: -2.75pt; position: fixed" src="/typo3temp/gt3math/b.svg" alt="x"> være</p>' +
        '<iframe src="https://evil"></iframe><img src="javascript:alert(1)">',
      HOST,
    );
    expect(html).not.toMatch(/onclick|script|iframe|javascript|position/);
    expect(html).toContain(`href="#/books/read/${HOST}?page=7"`);
    expect(html).toContain('href="https://da.wikipedia.org/" target="_blank" rel="noreferrer"');
    expect(html).toContain('<a>top</a>');
    expect(html).toContain(`<p class="ib-math-block"><img class="ib-math ib-math-display" src="https://${HOST}/typo3temp/gt3math/a.svg" alt="\\alpha"`);
    expect(html).toContain('style="vertical-align: -2.75pt"');
  });

  it('turns elements into blocks, with groups around what they hold', () => {
    const blocks = toBlocks(
      [
        { id: 1, type: 'textpic', content: { header: '', bodytext: '<p>Brødtekst</p>', gallery: { rows: [] } } },
        { id: 2, type: 'extended_cms_group_open', appearance: { extendedcmsElementType: 'example' }, content: { header: '<p>Eksempel 1.3.3</p>' } },
        { id: 3, type: 'textpic', content: { bodytext: '<p>Inde i eksemplet</p>' } },
        { id: 4, type: 'image', content: { imageMetaData: { medialabels: 'Figur 1.3.1', imagecaption: '' }, gallery: { rows: { 1: { columns: { 1: { publicUrl: `https://${HOST}/fileadmin/a.png`, properties: { alternative: 'Vektorer' }, highslide: { publicUrl: `https://${HOST}/fileadmin/a-stor.png` } } } } } } } },
        { id: 5, type: 'extended_cms_group_close', content: {} },
        { id: 6, type: 'textpic', appearance: { extendedcmsElementType: 'assignment-exercise' }, content: { header: '<p>Opgave 1.3.1</p>', bodytext: '<ol><li>Regn</li></ol>' } },
        { id: 7, type: 'systime_embed_pi1', content: { header: 'Video', url: 'https://youtu.be/stOQA7-qA3I' } },
        { id: 8, type: 'textpic', content: { bodytext: '<p>&nbsp;</p>' } },
        { id: 9, type: 'systimenews_newsfeed', content: { bodytext: '<p>Nyheder</p>' } },
      ],
      HOST,
    );
    expect(blocks.map((b) => b.kind)).toEqual(['text', 'group', 'text', 'embed']);
    const group = blocks[1] as Extract<(typeof blocks)[number], { kind: 'group' }>;
    expect(group).toMatchObject({ tone: 'example', header: 'Eksempel 1.3.3' });
    expect(group.children.map((b) => b.kind)).toEqual(['text', 'image']);
    expect(group.children[1]).toMatchObject({ label: 'Figur 1.3.1', images: [{ src: `https://${HOST}/fileadmin/a.png`, full: `https://${HOST}/fileadmin/a-stor.png`, alt: 'Vektorer' }] });
    expect(blocks[2]).toMatchObject({ tone: 'assignment', header: 'Opgave 1.3.1' });
  });

  it('marks a page the student only sees the start of', () => {
    const page = toReaderPage(
      {
        status: 403,
        page: { id: 128, title: 'Planer', breadcrumbs: [{ title: 'Forside', link: '/?id=1' }, { title: 'Vektorer', link: '/?id=117' }, { title: 'Planer', link: '/?id=128' }] },
        content: { colPos0: [{ id: 1, type: 'textpic', content: { bodytext: '<p>Ved en plan …</p>' } }] },
      },
      HOST,
      128,
    );
    expect(page).toMatchObject({ id: 128, title: 'Planer', locked: true });
    expect(page.crumbs.map((c) => c.id)).toEqual([1, 117, 128]);
  });
});

describe("the book's services", () => {
  it('reads a search hit, keeping only the <mark> of the HTML', () => {
    const hit = toHit({
      id: 'x/tt_content/2650',
      type: 'content',
      title_html: '<mark>Projektionsvektor</mark>',
      page_title: 'Vektorer',
      breadcrumb: [
        { uid: 525, title: 'Vektorer' },
        { uid: 520, title: 'Formelsamling' },
        { uid: 1, title: 'MAT A htx' },
      ],
      url: `https://${HOST}/?id=525#c2650`,
      snippets: ['a < b og <mark>vektor</mark> <img src=x onerror=alert(1)>'],
      nav_path: [0, 8, 4],
    });
    expect(hit).toMatchObject({ pageId: 525, cid: 2650, titleHtml: '<mark>Projektionsvektor</mark>', crumbs: [{ id: 520 }, { id: 525 }], order: [0, 8, 4, 2650] });
    expect(hit!.snippets[0]).toBe('a &lt; b og <mark>vektor</mark> &lt;img src=x onerror=alert(1)&gt;');
    expect(markedText('<mark onclick="x">a</mark>')).not.toContain('<mark onclick');
    expect(markedText("x&#x27;&#x27;(t) & y")).toBe("x&#x27;&#x27;(t) &amp; y");
  });

  it('reads a highlight and its note from the store', () => {
    const h = toHighlight({
      isbn: '9788743331117',
      pid: '525',
      quote: 'en vektor',
      timestampSortKey: 1796647069000,
      pageTitle: 'Vektorer',
      breadCrumb: 'Forside > Formelsamling > Vektorer',
      commentText: '<p>Husk &amp; lær</p><p>to linjer</p>',
      highlight: { hlcolor: 'hl-green', createdtstamp: 5, recreationdata: { startCID: 'c2650', ibkngData: { prev20TextContent: 'Her er ', next20TextContent: ' med længde' } } },
    });
    expect(h).toMatchObject({ key: '1796647069000', pageId: 525, cid: 2650, color: 'hl-green', note: 'Husk & lær\nto linjer', crumbs: 'Formelsamling › Vektorer', before: 'Her er ' });
    expect(noteText('<p></p>')).toBe('');
    expect(noteHtml('a < b\nc\n\nd')).toBe('<p>a &lt; b<br>c</p><p>d</p>');
  });
});

describe('highlights on the page', () => {
  const page = () => {
    document.body.innerHTML = `<div id="root">
      <div data-cid="1"><div data-hl-root><p>En vektor har en længde. En vektor har også en retning.</p></div></div>
      <div data-cid="2"><div data-hl-root><p><span class="ib-num">1</span>Linje   med
        mellemrum</p></div></div>
    </div>`;
    return document.getElementById('root')!;
  };

  it('finds the occurrence whose surroundings fit, ignoring whitespace', () => {
    const text = 'Envektorharenlængde.Envektorharogsåenretning.';
    expect(locate(text, 'En vektor')).toBe(0);
    expect(locate(text, 'En vektor', 'længde. ', ' har også')).toBe(20);
    expect(locate(text, 'ikke her')).toBe(-1);
  });

  it('marks highlights and takes the marks away again', () => {
    const root = page();
    const h = (over: Partial<Highlight>): Highlight => ({ key: 'k', pageId: 1, cid: 1, quote: '', color: 'hl-yellow', note: '', before: '', after: '', pageTitle: '', crumbs: '', createdAt: 0, ...over });
    const missing = markHighlights(root, [h({ key: 'a', quote: 'En vektor', before: 'en længde. ', note: 'x' }), h({ key: 'b', cid: 2, quote: 'Linje med mellemrum' }), h({ key: 'c', quote: 'findes ikke' })], () => '#ff0');
    expect(missing.map((m) => m.key)).toEqual(['c']);
    const a = root.querySelector('mark[data-hl="a"]')!;
    expect(a.textContent).toBe('En vektor');
    expect(a.previousSibling!.textContent).toBe('En vektor har en længde. ');
    expect(a.hasAttribute('data-note')).toBe(true);
    expect([...root.querySelectorAll('mark[data-hl="b"]')].map((m) => m.textContent).join('|')).toBe('Linje   med\n        mellemrum');
    expect(root.querySelector('.ib-num mark')).toBeNull();
    unmarkAll(root);
    expect(root.querySelector('mark')).toBeNull();
    expect(root.querySelector('[data-cid="1"] p')!.childNodes.length).toBe(1);
  });

  it('describes a selection the way ibog stores it', () => {
    const root = page();
    const p = root.querySelector('[data-cid="1"] p')!;
    const range = document.createRange();
    range.setStart(p.firstChild!, 25);
    range.setEnd(p.firstChild!, 34);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    const s = readSelection(root, sel)!;
    expect(s).toMatchObject({ cid: 1, quote: 'En vektor' });
    expect(s.draft.ranges).toEqual([{ start: null, end: null, startOffset: 25, endOffset: 34 }]);
    expect(s.draft.recreation.ibkngData).toMatchObject({ cid: '1', prev20TextContent: 'vektor har en længde. '.slice(-20), next20TextContent: ' har også en retning' });
    expect(s.draft.recreation.source.startMeta).toEqual({ parentTagName: 'P', parentIndex: 0, textOffset: 25 });
  });
});

describe('reading', () => {
  it('reads aloud in short pieces', () => {
    expect(chunks('Kort. Også kort. ' + 'ord '.repeat(80))).toEqual(['Kort. Også kort.', ...chunks('ord '.repeat(80))]);
    expect(chunks('ord '.repeat(80)).every((c) => c.length <= 220)).toBe(true);
  });

  it('keeps settings within bounds', () => {
    expect(cleanSettings({ font: 'comic' as never, size: 99, leading: 1.5, width: 'wide', voice: 'x', rate: 0.1 })).toEqual({ font: 'sans', size: 26, leading: 1.5, width: 'wide', voice: 'x', rate: 0.5 });
    const ok = { ...DEFAULT_SETTINGS };
    expect(cleanSettings(ok)).toBe(ok);
  });
});
