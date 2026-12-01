// Lectio's messages are BBCode, and Lectio only knows four tags: [b], [i], [u]
// and [url] / [url=…]. Everything else is shown as the text it is.

export type FormatTag = 'b' | 'i' | 'u';
export type Edit = { text: string; start: number; end: number };

/** Puts [tag]…[/tag] around the selection, or takes it off when it is already there. */
export function toggleTag(text: string, start: number, end: number, tag: FormatTag): Edit {
  const open = `[${tag}]`;
  const close = `[/${tag}]`;
  const sel = text.slice(start, end);
  // The tags sit just outside the selection.
  if (text.slice(start - open.length, start) === open && text.slice(end, end + close.length) === close) {
    return {
      text: text.slice(0, start - open.length) + sel + text.slice(end + close.length),
      start: start - open.length,
      end: end - open.length,
    };
  }
  // The selection includes the tags.
  if (sel.length >= open.length + close.length && sel.startsWith(open) && sel.endsWith(close)) {
    const inner = sel.slice(open.length, sel.length - close.length);
    return { text: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length };
  }
  // Keep spaces around a double-clicked word outside the tags.
  const lead = sel.length - sel.trimStart().length;
  const trail = sel.length - sel.trimEnd().length;
  const a = sel.trim() ? start + lead : start;
  const b = sel.trim() ? end - trail : end;
  const inner = text.slice(a, b);
  return {
    text: text.slice(0, a) + open + inner + close + text.slice(b),
    start: a + open.length,
    end: a + open.length + inner.length,
  };
}

/** An address as Lectio needs it: with http(s):// in front. */
export function normalizeHref(href: string): string {
  const h = href.trim();
  if (!h) return '';
  return /^[a-z][a-z\d+.-]*:/i.test(h) ? h : `https://${h}`;
}

/** Text without the BBCode tags Lectio knows. */
export const stripTags = (text: string) => text.replace(/\[\/?(?:b|i|u|url(?:=[^\]]*)?)\]/g, '');

/** Writes a link over the selection. Lectio shows no link when the text in it has tags, so those go. */
export function insertLink(text: string, start: number, end: number, href: string, label = ''): Edit {
  const url = normalizeHref(href).replace(/[[\]]/g, (c) => encodeURIComponent(c));
  const name = stripTags(label || text.slice(start, end)).replace(/[[\]]/g, '').trim();
  const code = !name || name === url || normalizeHref(name) === url ? `[url]${url}[/url]` : `[url=${url}]${name}[/url]`;
  const next = text.slice(0, start) + code + text.slice(end);
  return { text: next, start: start + code.length, end: start + code.length };
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HTML_TAG: Record<FormatTag, string> = { b: 'strong', i: 'em', u: 'u' };

/**
 * BBCode as Lectio shows it: [b], [i] and [u] (also unclosed, to the end), links
 * with only plain text inside, and every other bracket as written.
 */
export function bbcodeToHtml(text: string): string {
  const out: string[] = [];
  const stack: FormatTag[] = [];
  const re = /\[(\/?)(b|i|u)\]|\[url(?:=([^\]]*))?\]([^[]*)\[\/url\]/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    out.push(escape(text.slice(last, m.index)));
    last = re.lastIndex;
    if (m[2]) {
      const tag = m[2] as FormatTag;
      if (!m[1]) {
        stack.push(tag);
        out.push(`<${HTML_TAG[tag]}>`);
      } else if (stack.at(-1) === tag) {
        stack.pop();
        out.push(`</${HTML_TAG[tag]}>`);
      } else out.push(escape(m[0]));
    } else {
      const label = m[4];
      const href = normalizeHref(m[3] ?? label);
      if (/^https?:\/\//i.test(href) && label.trim()) out.push(`<a href="${escape(href)}">${escape(label)}</a>`);
      else out.push(escape(m[0]));
    }
  }
  out.push(escape(text.slice(last)));
  while (stack.length) out.push(`</${HTML_TAG[stack.pop()!]}>`);
  return out.join('').replace(/\r?\n/g, '<br>');
}
