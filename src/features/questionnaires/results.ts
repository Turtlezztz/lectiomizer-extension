// Spørgeskema results (spoergeskemarapportering.aspx): types for the reader,
// and the pure logic behind the page – filtering respondents by their answers
// and counting the distribution again for the ones left.

export interface Respondent {
  /** Context card id when Lectio shows names, else "Respondent #n" (stable across questions). */
  key: string;
  name: string;
  /** Initials for teachers, class and number for students ("L3b 26"). Empty when anonymous. */
  code: string;
  /** "lærer", or the student's team ("2024 Lb"). Empty when anonymous. */
  group: string;
  anonymous: boolean;
  role: 'teacher' | 'student' | null;
}

export interface ResultResponse {
  respondent: Respondent;
  /** As Lectio shows it: choices joined by ", ", or the text answer (line breaks kept). */
  answer: string;
  /** Choice questions: the chosen option labels. */
  choices: string[];
}

export interface ResultOption {
  label: string;
  count: number;
  percent: number;
}

export interface ResultQuestion {
  key: string;
  number: string;
  title: string;
  /** 1 = Overskrift (section), 2 = question */
  level: 1 | 2;
  text: Element | null;
  kind: 'choice' | 'text' | 'info';
  /** Choice questions where respondents could pick several options. */
  multiple: boolean;
  options: ResultOption[];
  unanswered: { count: number; percent: number } | null;
  responses: ResultResponse[];
}

export interface ResultStatRow {
  label: string;
  enrolled: number;
  submitted: number;
  submittedInclLeft: number;
  notAnswered: number;
}

export interface QuestionnaireResults {
  id: string | null;
  title: string;
  owner: string;
  ownerId: string;
  /** "Ja (28/10 11:19 - 29/1 11:19)" */
  answering: string;
  reporting: string;
  anonymous: boolean;
  stats: { groups: ResultStatRow[]; total: ResultStatRow | null } | null;
  questions: ResultQuestion[];
  links: { questionnaire: string | null; excelAll: string | null; excelMatrix: string | null };
}

// ------------------------------------------------------------ respondents & filters

/** Everyone who answered, in Lectio's order. */
export function respondentsOf(results: Pick<QuestionnaireResults, 'questions'>): Respondent[] {
  const seen = new Map<string, Respondent>();
  for (const q of results.questions) for (const r of q.responses) if (!seen.has(r.respondent.key)) seen.set(r.respondent.key, r.respondent);
  return [...seen.values()];
}

/** The group a respondent is counted under in the group filter. */
export const groupOf = (r: Respondent) => (r.role === 'teacher' ? 'Lærere' : r.group || '');

export function groupsOf(respondents: Respondent[]): Array<{ group: string; count: number }> {
  const counts = new Map<string, number>();
  for (const r of respondents) {
    const g = groupOf(r);
    if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return [...counts]
    .map(([group, count]) => ({ group, count }))
    .sort((a, b) => (a.group === 'Lærere' ? -1 : b.group === 'Lærere' ? 1 : a.group.localeCompare(b.group, 'da', { numeric: true })));
}

export interface ResultFilter {
  /** Chosen options: a respondent must match every question here (any of its options). */
  choices: Array<{ question: string; option: string }>;
  group: string | null;
}

export const NO_FILTER: ResultFilter = { choices: [], group: null };
export const isFiltered = (f: ResultFilter) => f.choices.length > 0 || !!f.group;

/** Add or remove one option from the filter. */
export function toggleChoice(filter: ResultFilter, question: string, option: string): ResultFilter {
  const has = filter.choices.some((c) => c.question === question && c.option === option);
  return {
    ...filter,
    choices: has ? filter.choices.filter((c) => !(c.question === question && c.option === option)) : [...filter.choices, { question, option }],
  };
}

/** Keys of the respondents the filter lets through; null when there is no filter. */
export function matchingKeys(results: Pick<QuestionnaireResults, 'questions'>, filter: ResultFilter): Set<string> | null {
  if (!isFiltered(filter)) return null;
  let keys = new Set(respondentsOf(results).filter((r) => !filter.group || groupOf(r) === filter.group).map((r) => r.key));
  const byQuestion = new Map<string, string[]>();
  for (const c of filter.choices) byQuestion.set(c.question, [...(byQuestion.get(c.question) ?? []), c.option]);
  for (const [qKey, options] of byQuestion) {
    const q = results.questions.find((x) => x.key === qKey);
    if (!q) continue;
    const ok = new Set(q.responses.filter((r) => r.choices.some((c) => options.includes(c))).map((r) => r.respondent.key));
    keys = new Set([...keys].filter((k) => ok.has(k)));
  }
  return keys;
}

export const responsesFor = (q: ResultQuestion, keys: Set<string> | null) => (keys ? q.responses.filter((r) => keys.has(r.respondent.key)) : q.responses);

export interface Tally {
  options: ResultOption[];
  unanswered: { count: number; percent: number } | null;
  /** Respondents the percentages are of. */
  total: number;
}

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);

/**
 * The distribution of a choice question. Unfiltered it is Lectio's own numbers;
 * filtered, it is counted again from the answers of the respondents left.
 */
export function tally(q: ResultQuestion, keys: Set<string> | null): Tally {
  if (!keys || !q.responses.length) {
    const total = q.responses.length || q.options.reduce((s, o) => s + o.count, 0) + (q.unanswered?.count ?? 0);
    return { options: q.options, unanswered: q.unanswered, total };
  }
  const responses = responsesFor(q, keys);
  const total = responses.length;
  const options = q.options.map((o) => {
    const count = responses.filter((r) => r.choices.includes(o.label)).length;
    return { label: o.label, count, percent: pct(count, total) };
  });
  const none = responses.filter((r) => !r.choices.length).length;
  return { options, unanswered: q.unanswered || none ? { count: none, percent: pct(none, total) } : null, total };
}

/** Text answers that say something. */
export const textAnswers = (q: ResultQuestion, keys: Set<string> | null) => responsesFor(q, keys).filter((r) => r.answer.trim() !== '');

/** "Ja (28/10 11:19 - 29/1 11:19)" → { open: true, period: "28/10 11:19 – 29/1 11:19" } */
export function openState(value: string): { open: boolean | null; period: string } {
  const m = value.match(/^(ja|nej)\b\s*(?:\((.*)\))?/i);
  if (!m) return { open: null, period: value };
  return { open: /^ja$/i.test(m[1]), period: (m[2] ?? '').replace(/\s+-\s+/, ' – ') };
}

/** Lectio's "Indsendte" of "Tilmeldte" as a share. */
export function responseRate(results: Pick<QuestionnaireResults, 'stats'>): { submitted: number; enrolled: number; percent: number } | null {
  const t = results.stats?.total;
  if (!t || !t.enrolled) return null;
  return { submitted: t.submitted, enrolled: t.enrolled, percent: pct(t.submitted, t.enrolled) };
}

/** Human description of a filter, for the page and the exports. */
export function describeFilter(results: Pick<QuestionnaireResults, 'questions'>, filter: ResultFilter): string {
  const parts: string[] = [];
  if (filter.group) parts.push(filter.group);
  const byQuestion = new Map<string, string[]>();
  for (const c of filter.choices) byQuestion.set(c.question, [...(byQuestion.get(c.question) ?? []), c.option]);
  for (const [qKey, options] of byQuestion) {
    const q = results.questions.find((x) => x.key === qKey);
    parts.push(`${q?.number ? `${q.number}: ` : ''}${options.map((o) => `“${o}”`).join(' eller ')}`);
  }
  return parts.join(' og ');
}
