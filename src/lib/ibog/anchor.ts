// Finds highlights in the reader's page and marks them, and describes a new
// selection the way ibog's reader stores it.
//
// A highlight is found by its text inside its element ([data-cid]), with the
// 20 characters before and after it to tell repeats apart. Whitespace is
// ignored when matching, since the book's own reader and ours lay out the same
// text with different spaces and line breaks. Only text inside [data-hl-root]
// (the book's HTML, which React doesn't touch after rendering it) is marked.

import type { Highlight, NewHighlight, Recreation } from './services';

interface Char {
  node: Text;
  offset: number;
}

/** The non-whitespace characters under `root`, each with where it sits. */
function charsOf(root: Element): { text: string; chars: Char[] } {
  const chars: Char[] = [];
  let text = '';
  const roots = root.matches('[data-hl-root]') ? [root] : Array.from(root.querySelectorAll('[data-hl-root]'));
  for (const r of roots) {
    const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => ((n.parentElement?.closest('.ib-num') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)),
    });
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      const s = n.data;
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s[i])) continue;
        text += s[i];
        chars.push({ node: n, offset: i });
      }
    }
  }
  return { text, chars };
}

const squeeze = (s: string) => s.replace(/\s+/g, '');

/** Characters shared by the end of `a` and the end of `b` (or their starts, with `fromStart`). */
function overlap(a: string, b: string, fromStart: boolean): number {
  let n = 0;
  while (n < a.length && n < b.length && (fromStart ? a[n] === b[n] : a[a.length - 1 - n] === b[b.length - 1 - n])) n++;
  return n;
}

/** Where a quote is in `text` (both without whitespace): the occurrence whose surroundings fit best. */
export function locate(text: string, quote: string, before = '', after = ''): number {
  const q = squeeze(quote);
  if (!q) return -1;
  const b = squeeze(before);
  const a = squeeze(after);
  let best = -1;
  let bestScore = -1;
  for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1)) {
    const score = overlap(text.slice(Math.max(0, i - b.length), i), b, false) + overlap(text.slice(i + q.length, i + q.length + a.length), a, true);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

/** Wraps characters [from, to] (inclusive, from charsOf) in marks, one per text node. */
function wrap(chars: Char[], from: number, to: number, make: () => HTMLElement): HTMLElement[] {
  const pieces: { node: Text; start: number; end: number }[] = [];
  for (let i = from; i <= to; i++) {
    const c = chars[i];
    const last = pieces[pieces.length - 1];
    if (last && last.node === c.node) last.end = c.offset + 1;
    else pieces.push({ node: c.node, start: c.offset, end: c.offset + 1 });
  }
  return pieces.map(({ node, start, end }) => {
    if (end < node.length) node.splitText(end);
    const target = start > 0 ? node.splitText(start) : node;
    const mark = make();
    target.parentNode!.insertBefore(mark, target);
    mark.appendChild(target);
    return mark;
  });
}

export function unmarkAll(root: Element) {
  const parents = new Set<Node>();
  root.querySelectorAll('mark.ib-hl').forEach((m) => {
    const parent = m.parentNode!;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parents.add(parent);
  });
  parents.forEach((p) => p.normalize());
}

/** Marks the page's highlights; returns those it couldn't find. */
export function markHighlights(root: Element, highlights: Highlight[], hex: (color: string) => string): Highlight[] {
  unmarkAll(root);
  const missing: Highlight[] = [];
  for (const h of highlights) {
    const scope = (h.cid && root.querySelector(`[data-cid="${h.cid}"]`)) || root;
    let { text, chars } = charsOf(scope);
    let at = locate(text, h.quote, h.before, h.after);
    if (at < 0 && scope !== root) {
      ({ text, chars } = charsOf(root));
      at = locate(text, h.quote, h.before, h.after);
    }
    if (at < 0) {
      missing.push(h);
      continue;
    }
    const marks = wrap(chars, at, at + squeeze(h.quote).length - 1, () => {
      const m = document.createElement('mark');
      m.className = 'ib-hl';
      m.dataset.hl = h.key;
      m.style.setProperty('--hl', hex(h.color));
      return m;
    });
    if (h.note) marks[marks.length - 1].dataset.note = '';
  }
  return missing;
}

// ---------------------------------------------------------------- a new selection

const PARAGRAPH = 'li, p, div, dl, dt, dd, td';
const collapse = (s: string) => s.replace(/\s+/g, ' ');

/** Text from the start of `el` to a point in it. */
function textBefore(el: Element, node: Node, offset: number): string {
  const r = document.createRange();
  r.setStart(el, 0);
  r.setEnd(node, offset);
  return r.toString();
}

function pathOf(el: Element, root: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
    const same = e.parentElement ? Array.from(e.parentElement.children).filter((c) => c.tagName === e!.tagName) : [];
    parts.unshift(same.length > 1 ? `${e.tagName.toLowerCase()}:nth-of-type(${same.indexOf(e) + 1})` : e.tagName.toLowerCase());
  }
  return [`#c${root.getAttribute('data-cid')}`, ...parts].join(' > ');
}

export interface Selected {
  cid: number;
  quote: string;
  /** Viewport rectangle of the selection, for placing the toolbar. */
  rect: DOMRect;
  /** The fields of a NewHighlight that come from the page. */
  draft: Pick<NewHighlight, 'quote' | 'ranges' | 'recreation'>;
}

/** The current selection inside `root`, when it is text in one element of the book. */
export function readSelection(root: Element, selection: Selection | null): Selected | null {
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const common = range.commonAncestorContainer;
  const commonEl = common.nodeType === 1 ? (common as Element) : common.parentElement;
  const block = commonEl?.closest('[data-cid]');
  if (!block || !root.contains(block)) return null;
  const startEl = range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement;
  const endEl = range.endContainer.nodeType === 1 ? (range.endContainer as Element) : range.endContainer.parentElement;
  if (!startEl?.closest('[data-hl-root]') || !endEl?.closest('[data-hl-root]')) return null;
  const quote = collapse(range.toString()).trim();
  if (quote.length < 2) return null;

  const cid = Number(block.getAttribute('data-cid'));
  const startP = startEl.closest(PARAGRAPH) || block;
  const endP = endEl.closest(PARAGRAPH) || block;
  const all = collapse(block.textContent || '');
  const before = collapse(textBefore(block, range.startContainer, range.startOffset));
  const after = all.slice(before.length + collapse(range.toString()).length);
  const startOffset = textBefore(startP, range.startContainer, range.startOffset).length;
  const endOffset = textBefore(endP, range.endContainer, range.endOffset).length;
  const indexIn = (el: Element) => Math.max(0, Array.from(block.getElementsByTagName(el.tagName)).indexOf(el));
  const sibs = (el: Element) => (el.parentElement ? el.parentElement.children.length : 1);
  const prevSibs = (el: Element) => (el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : 0);

  const recreation: Recreation = {
    startCID: String(cid),
    endCID: String(cid),
    startSelectionInnerText: collapse(startP.textContent || ''),
    endSelectionInnerText: collapse(endP.textContent || ''),
    selectedTextStartAndEndObject: { startSelectedText: quote, endSelectedText: quote },
    specialSelectedText: '',
    mathObject: '',
    numberofPrevSiblingsOnCIDStartNode: prevSibs(startP),
    numberofPrevSiblingsOnCIDEndNode: prevSibs(endP),
    numberOfSiblingsOnStartNode: sibs(startP),
    numberOfSiblingsOnEndNode: sibs(endP),
    totalSiblingsToCIDs: 0,
    startCtypes: null,
    endCTypes: null,
    source: {
      startMeta: { parentTagName: startP.tagName, parentIndex: indexIn(startP), textOffset: startOffset },
      endMeta: { parentTagName: endP.tagName, parentIndex: indexIn(endP), textOffset: endOffset },
      text: range.toString(),
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    },
    ibkngData: {
      cid: String(cid),
      prev20TextContent: before.slice(-20),
      next20TextContent: after.slice(0, 20),
      isPageNote: false,
      elementPath: pathOf(startP, block),
      newElementPath: pathOf(startP, block),
      prevNextTextContent: { before, after, acrossElements: startP !== endP },
    },
  };
  return {
    cid,
    quote,
    rect: range.getBoundingClientRect?.() ?? new DOMRect(),
    draft: { quote, ranges: [{ start: null, end: null, startOffset, endOffset }], recreation },
  };
}
