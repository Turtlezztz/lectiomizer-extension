// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { bbcodeToHtml, insertLink, normalizeHref, toggleTag } from '@/features/messages/bbcode';
import { sanitize } from '@/components/RichText';

describe('toggleTag', () => {
  it('wraps the selection and keeps it selected', () => {
    expect(toggleTag('hej med dig', 4, 7, 'b')).toEqual({ text: 'hej [b]med[/b] dig', start: 7, end: 10 });
  });
  it('puts the cursor between the tags when nothing is selected', () => {
    expect(toggleTag('hej ', 4, 4, 'i')).toEqual({ text: 'hej [i][/i]', start: 7, end: 7 });
  });
  it('leaves spaces around a double-clicked word outside', () => {
    expect(toggleTag('hej med dig', 3, 8, 'u').text).toBe('hej [u]med[/u] dig');
  });
  it('takes the tags off again, inside or outside the selection', () => {
    expect(toggleTag('hej [b]med[/b] dig', 7, 10, 'b')).toEqual({ text: 'hej med dig', start: 4, end: 7 });
    expect(toggleTag('hej [b]med[/b] dig', 4, 14, 'b')).toEqual({ text: 'hej med dig', start: 4, end: 7 });
  });
});

describe('insertLink', () => {
  it('uses [url] when there is no other text', () => {
    expect(insertLink('se ', 3, 3, 'www.dr.dk').text).toBe('se [url]https://www.dr.dk[/url]');
  });
  it('names the link with the selection, without tags Lectio would not show', () => {
    expect(insertLink('se [b]her[/b]', 3, 13, 'dr.dk').text).toBe('se [url=https://dr.dk]her[/url]');
  });
  it('keeps the scheme it was given', () => {
    expect(normalizeHref(' http://x.dk ')).toBe('http://x.dk');
  });
});

describe('bbcodeToHtml', () => {
  it('shows the four tags like Lectio', () => {
    expect(bbcodeToHtml('[b]a[/b] [i]b[/i] [u]c[/u]')).toBe('<strong>a</strong> <em>b</em> <u>c</u>');
    expect(bbcodeToHtml('[url]www.dr.dk[/url]')).toBe('<a href="https://www.dr.dk">www.dr.dk</a>');
    expect(bbcodeToHtml('[url=https://dr.dk]DR[/url]')).toBe('<a href="https://dr.dk">DR</a>');
  });
  it('leaves other tags, HTML and tagged link text as text', () => {
    expect(bbcodeToHtml('[s]x[/s] <b>y</b>')).toBe('[s]x[/s] &lt;b&gt;y&lt;/b&gt;');
    expect(bbcodeToHtml('[url=dr.dk][b]x[/b][/url]')).toBe('[url=dr.dk]<strong>x</strong>[/url]');
    expect(bbcodeToHtml('[url=javascript:alert(1)]x[/url]')).toBe('[url=javascript:alert(1)]x[/url]');
  });
  it('runs an unclosed tag to the end, and keeps line breaks', () => {
    expect(bbcodeToHtml('[b]a\nb')).toBe('<strong>a<br>b</strong>');
  });
});

describe('sanitize', () => {
  it("turns Lectio's bb_ spans into bold, italic and underline", () => {
    const el = document.createElement('div');
    el.innerHTML = '<span class="bb_b">a</span><span class="bb_i">b</span><span class="bb_u">c</span><span class="x">d</span>';
    expect(sanitize(el)).toBe('<strong>a</strong><em>b</em><u>c</u><span>d</span>');
  });
});
