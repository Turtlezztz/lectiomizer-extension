// Things the student mentioned with @ in a question: a lesson, an assignment,
// a message, an iBog or one of the fixed pages (fravær, karakterer …). The
// question keeps "@label" as the student wrote it; the model also gets each
// mention's id, so it can look exactly that up instead of searching for it.

export type MentionKind = 'lesson' | 'assignment' | 'message' | 'ibook' | 'page';

export interface Mention {
  kind: MentionKind;
  /** What the question says after the @. */
  label: string;
  /** What the model reads: the id and the tool that takes it, e.g. "opgave-id 123 (get_assignment)". */
  ref: string;
}

const KINDS: Record<MentionKind, string> = {
  lesson: 'lektion',
  assignment: 'opgave',
  message: 'besked',
  ibook: 'iBog',
  page: 'side',
};

/** The mentions still in the text (the student may have deleted some), once each. */
export function mentionsIn(text: string, mentions: Mention[]): Mention[] {
  const seen = new Set<string>();
  return mentions.filter((m) => {
    const key = `${m.kind}:${m.ref}`;
    if (seen.has(key) || !text.includes(`@${m.label}`)) return false;
    seen.add(key);
    return true;
  });
}

/** The question as the model reads it: the text, then what each @ points at. */
export function withMentions(text: string, mentions: Mention[] = []): string {
  if (!mentions.length) return text;
  const lines = mentions.map((m) => `- @${m.label}: ${KINDS[m.kind]}, ${m.ref}`);
  return `${text}\n\n(Eleven har nævnt disse med @; slå dem op med de angivne id'er:\n${lines.join('\n')})`;
}

/** The text cut into plain runs and mentions, for showing a sent question. */
export function splitMentions(text: string, mentions: Mention[] = []): Array<{ text: string; mention?: Mention }> {
  const labels = [...new Set(mentions.map((m) => m.label))].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!labels.length) return [{ text }];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`@(${labels.map(escape).join('|')})`, 'g');
  const out: Array<{ text: string; mention?: Mention }> = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index! > last) out.push({ text: text.slice(last, match.index) });
    out.push({ text: match[0], mention: mentions.find((m) => m.label === match[1]) });
    last = match.index! + match[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/**
 * The open @ before the caret: its position and what has been typed after it,
 * or null. The @ starts the text or follows a space, and the query is short
 * and on one line (it may hold spaces: "@dansk afl").
 */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null;
  const query = before.slice(at + 1);
  if (query.length > 40 || /[\n@]/.test(query) || /^\s/.test(query) || /\s{2}/.test(query)) return null;
  return { start: at, query };
}
