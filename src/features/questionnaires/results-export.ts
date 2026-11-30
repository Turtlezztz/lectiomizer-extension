// Export of Spørgeskema results: CSV for Excel/Sheets (one row per respondent,
// or the counts), a standalone HTML report (also what is printed to PDF),
// Markdown and JSON. Pure: results in, a string out. Every export carries the
// filter on the page, so what is exported is what is shown.
import {
  describeFilter, isFiltered, matchingKeys, openState, respondentsOf, responseRate, responsesFor, tally, textAnswers,
  type QuestionnaireResults, type ResultFilter, type ResultQuestion,
} from './results';

export type ExportFormat = 'pdf' | 'html' | 'csv-responses' | 'csv-summary' | 'markdown' | 'json';

export interface ExportOptions {
  filter: ResultFilter;
  /** HTML/PDF/Markdown: add a table with every respondent's answers. */
  includeResponses?: boolean;
  madeAt?: Date;
}

const plain = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const heading = (q: ResultQuestion) => `${q.number ? `${q.number} ` : ''}${q.title}`.trim();
const pctText = (n: number) => `${n.toLocaleString('da-DK', { maximumFractionDigits: 1 })} %`;
const stamp = (d: Date) => d.toLocaleString('da-DK', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const answerable = (q: ResultQuestion) => q.kind !== 'info';

function scope(results: QuestionnaireResults, filter: ResultFilter) {
  const keys = matchingKeys(results, filter);
  const respondents = respondentsOf(results).filter((r) => !keys || keys.has(r.key));
  return { keys, respondents };
}

/** File name without extension: the title, safe for every OS. */
export function exportName(results: Pick<QuestionnaireResults, 'title'>): string {
  const base = (results.title || 'Spørgeskema').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${base || 'Spørgeskema'} – resultater`;
}

// ------------------------------------------------------------ CSV

/** Danish Excel opens ";"-separated UTF-8 with a BOM correctly, with commas inside answers left alone. */
const SEP = ';';
const cell = (value: string | number) => {
  const s = String(value);
  return /[;"\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: Array<Array<string | number>>) => '﻿' + rows.map((r) => r.map(cell).join(SEP)).join('\r\n') + '\r\n';

/** One row per respondent, one column per question. */
export function toCsvResponses(results: QuestionnaireResults, { filter }: ExportOptions): string {
  const { respondents } = scope(results, filter);
  const questions = results.questions.filter(answerable);
  const named = respondents.some((r) => !r.anonymous);
  const head = ['Respondent', ...(named ? ['Klasse/initialer', 'Gruppe'] : []), ...questions.map(heading)];
  const byQuestion = questions.map((q) => new Map(q.responses.map((r) => [r.respondent.key, r])));
  const rows = respondents.map((r) => [
    r.name,
    ...(named ? [r.code, r.role === 'teacher' ? 'Lærer' : r.group] : []),
    ...byQuestion.map((m) => {
      const a = m.get(r.key);
      return a ? (a.choices.length ? a.choices.join(', ') : a.answer) : '';
    }),
  ]);
  return csv([head, ...rows]);
}

/** The distribution of every choice question, and how many wrote a text answer. */
export function toCsvSummary(results: QuestionnaireResults, { filter }: ExportOptions): string {
  const { keys } = scope(results, filter);
  const rows: Array<Array<string | number>> = [['Nr.', 'Spørgsmål', 'Svarmulighed', 'Antal', 'Procent']];
  for (const q of results.questions) {
    if (q.kind === 'choice') {
      const t = tally(q, keys);
      for (const o of t.options) rows.push([q.number, q.title, o.label, o.count, o.percent.toLocaleString('da-DK')]);
      if (t.unanswered) rows.push([q.number, q.title, 'Ubesvaret', t.unanswered.count, t.unanswered.percent.toLocaleString('da-DK')]);
    } else if (q.kind === 'text') {
      rows.push([q.number, q.title, 'Skriftlige svar', textAnswers(q, keys).length, '']);
    }
  }
  return csv(rows);
}

// ------------------------------------------------------------ JSON

export function toJson(results: QuestionnaireResults, { filter, madeAt = new Date() }: ExportOptions): string {
  const { keys, respondents } = scope(results, filter);
  return JSON.stringify(
    {
      title: results.title,
      owner: results.owner,
      anonymous: results.anonymous,
      answering: results.answering,
      reporting: results.reporting,
      stats: results.stats,
      filter: isFiltered(filter) ? describeFilter(results, filter) : null,
      respondents: respondents.length,
      exportedAt: madeAt.toISOString(),
      questions: results.questions.map((q) => {
        const base = { number: q.number, title: q.title, text: plain(q.text) || undefined, kind: q.kind };
        if (q.kind === 'info') return base;
        const answers = responsesFor(q, keys).map((r) => ({
          respondent: r.respondent.anonymous ? r.respondent.name : { name: r.respondent.name, code: r.respondent.code, group: r.respondent.group },
          answer: q.kind === 'choice' ? (q.multiple ? r.choices : r.choices[0] ?? null) : r.answer,
        }));
        if (q.kind === 'text') return { ...base, answers };
        const t = tally(q, keys);
        return { ...base, multiple: q.multiple, options: t.options, unanswered: t.unanswered?.count ?? 0, answers };
      }),
    },
    null,
    2,
  );
}

// ------------------------------------------------------------ Markdown

const md = (s: string) => s.replace(/([\\`*_[\]|<>])/g, '\\$1').replace(/\n/g, ' ');

export function toMarkdown(results: QuestionnaireResults, { filter, includeResponses, madeAt = new Date() }: ExportOptions): string {
  const { keys, respondents } = scope(results, filter);
  const out = [`# ${md(results.title || 'Spørgeskema')}`, ''];
  const meta = [results.owner && `Ejer: ${md(results.owner)}`, results.anonymous && 'Anonymt', rateLine(results)].filter(Boolean);
  if (meta.length) out.push(meta.join(' · '), '');
  if (isFiltered(filter)) out.push(`> Filter: ${md(describeFilter(results, filter))} (${respondents.length} respondenter)`, '');
  for (const q of results.questions) {
    out.push(`${q.level === 1 ? '##' : '###'} ${md(heading(q))}`, '');
    const intro = plain(q.text);
    if (intro) out.push(`*${md(intro)}*`, '');
    if (q.kind === 'choice') {
      const t = tally(q, keys);
      out.push('| Svar | Antal | Andel |', '| --- | ---: | ---: |');
      for (const o of t.options) out.push(`| ${md(o.label)} | ${o.count} | ${pctText(o.percent)} |`);
      if (t.unanswered) out.push(`| *Ubesvaret* | ${t.unanswered.count} | ${pctText(t.unanswered.percent)} |`);
      out.push('');
    } else if (q.kind === 'text') {
      const answers = textAnswers(q, keys);
      if (!answers.length) out.push('*Ingen skriftlige svar.*');
      for (const a of answers) out.push(`- ${a.respondent.anonymous ? '' : `**${md(a.respondent.name)}:** `}${md(a.answer)}`);
      out.push('');
    }
  }
  if (includeResponses) {
    const questions = results.questions.filter(answerable);
    out.push('## Alle besvarelser', '', `| Respondent | ${questions.map((q) => md(q.number || q.title)).join(' | ')} |`, `| --- |${' --- |'.repeat(questions.length)}`);
    const maps = questions.map((q) => new Map(q.responses.map((r) => [r.respondent.key, r.answer])));
    for (const r of respondents) out.push(`| ${md(r.name)} | ${maps.map((m) => md(m.get(r.key) ?? '')).join(' | ')} |`);
    out.push('');
  }
  out.push(`---`, `*Eksporteret fra Lectiomizer ${stamp(madeAt)}*`, '');
  return out.join('\n');
}

function rateLine(results: QuestionnaireResults) {
  const rate = responseRate(results);
  return rate ? `${rate.submitted} af ${rate.enrolled} har svaret (${pctText(rate.percent)})` : '';
}

// ------------------------------------------------------------ HTML (and PDF)

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
  :root { color-scheme: light; --accent: #d4553a; --muted: #6b6560; --line: #e7e3df; }
  * { box-sizing: border-box; }
  body { font: 14px/1.5 -apple-system, "Segoe UI", Inter, Roboto, sans-serif; color: #2a2522; background: #fff; max-width: 820px; margin: 0 auto; padding: 36px 24px 72px; }
  h1 { font-size: 26px; line-height: 1.2; margin: 0 0 6px; letter-spacing: -.02em; }
  .meta { color: var(--muted); font-size: 13px; margin: 0 0 18px; }
  .meta span + span::before { content: " · "; }
  .cards { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 8px; }
  .card { flex: 1 1 140px; border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; }
  .card b { display: block; font-size: 22px; font-variant-numeric: tabular-nums; }
  .card small { color: var(--muted); font-size: 12px; }
  .filter { margin: 14px 0 0; padding: 8px 12px; border-radius: 8px; background: #fbeeea; color: #8a2f1c; font-size: 13px; }
  h2.section { font-size: 19px; margin: 36px 0 4px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
  section.q { margin: 26px 0 0; break-inside: avoid; }
  section.q h3 { font-size: 15.5px; margin: 0 0 2px; }
  section.q h3 .n { color: var(--muted); font-variant-numeric: tabular-nums; margin-right: 6px; }
  .intro { color: var(--muted); margin: 0 0 8px; font-size: 13px; }
  .kind { color: var(--muted); font-size: 12px; margin: 0 0 8px; }
  table.bars { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  table.bars td { padding: 4px 0; vertical-align: middle; }
  table.bars td.label { width: 38%; padding-right: 12px; }
  table.bars td.bar { width: 46%; }
  table.bars td.num { width: 8%; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; padding-left: 10px; }
  table.bars td.pct { color: var(--muted); }
  table.bars tr.none td { color: var(--muted); font-style: italic; }
  .track { height: 10px; border-radius: 5px; background: #f2efec; overflow: hidden; }
  .fill { height: 100%; border-radius: 5px; background: var(--accent); }
  tr.none .fill { background: #c9c3bd; }
  .track, .fill { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  ul.answers { list-style: none; margin: 0; padding: 0; }
  ul.answers li { padding: 8px 12px; margin: 0 0 6px; border-left: 3px solid var(--line); background: #faf9f8; white-space: pre-wrap; break-inside: avoid; }
  ul.answers li b { display: block; font-size: 12px; color: var(--muted); font-weight: 600; white-space: normal; }
  .empty { color: var(--muted); font-style: italic; }
  table.all { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 10px; }
  table.all th, table.all td { border: 1px solid var(--line); padding: 3px 6px; text-align: left; vertical-align: top; }
  table.all th { background: #f6f4f2; }
  footer { margin-top: 48px; color: var(--muted); font-size: 12px; }
  @page { margin: 16mm 14mm; }
  @media print { body { max-width: none; padding: 0; } h2 { break-after: avoid; } section.q h3 { break-after: avoid; } }
`;

function questionHtml(q: ResultQuestion, keys: Set<string> | null): string {
  if (q.kind === 'info' && q.level === 1) {
    const intro = plain(q.text);
    return `<h2 class="section">${q.number ? `<span class="n">${esc(q.number)}</span> ` : ''}${esc(q.title)}</h2>${intro ? `<p class="intro">${esc(intro)}</p>` : ''}`;
  }
  const parts = [`<section class="q"><h3>${q.number ? `<span class="n">${esc(q.number)}</span>` : ''}${esc(q.title || 'Spørgsmål')}</h3>`];
  const intro = plain(q.text);
  if (intro) parts.push(`<p class="intro">${esc(intro)}</p>`);
  if (q.kind === 'choice') {
    const t = tally(q, keys);
    parts.push(`<p class="kind">${q.multiple ? 'Flere svar mulige' : 'Ét svar'} · ${t.total} respondenter</p><table class="bars">`);
    const row = (label: string, count: number, percent: number, cls = '') =>
      `<tr class="${cls}"><td class="label">${esc(label)}</td><td class="bar"><div class="track"><div class="fill" style="width:${Math.min(100, percent).toFixed(1)}%"></div></div></td><td class="num">${count}</td><td class="num pct">${pctText(percent)}</td></tr>`;
    for (const o of t.options) parts.push(row(o.label, o.count, o.percent));
    if (t.unanswered?.count) parts.push(row('Ubesvaret', t.unanswered.count, t.unanswered.percent, 'none'));
    parts.push('</table>');
  } else if (q.kind === 'text') {
    const answers = textAnswers(q, keys);
    parts.push(`<p class="kind">${answers.length} skriftlige svar</p>`);
    parts.push(
      answers.length
        ? `<ul class="answers">${answers.map((a) => `<li>${a.respondent.anonymous ? '' : `<b>${esc(a.respondent.name)}</b>`}${esc(a.answer)}</li>`).join('')}</ul>`
        : '<p class="empty">Ingen skriftlige svar.</p>',
    );
  }
  parts.push('</section>');
  return parts.join('');
}

export function toHtml(results: QuestionnaireResults, { filter, includeResponses, madeAt = new Date() }: ExportOptions): string {
  const { keys, respondents } = scope(results, filter);
  const rate = responseRate(results);
  const answering = openState(results.answering);
  const meta = [
    results.owner && `Ejer: ${esc(results.owner)}`,
    results.anonymous && 'Anonym besvarelse',
    answering.period && `Besvarelse ${esc(answering.period)}`,
  ].filter(Boolean);
  const cards = [
    rate && `<div class="card"><b>${pctText(rate.percent)}</b><small>svarprocent</small></div>`,
    rate && `<div class="card"><b>${rate.submitted}</b><small>af ${rate.enrolled} har svaret</small></div>`,
    `<div class="card"><b>${results.questions.filter(answerable).length}</b><small>spørgsmål</small></div>`,
  ].filter(Boolean);
  let all = '';
  if (includeResponses) {
    const questions = results.questions.filter(answerable);
    const maps = questions.map((q) => new Map(q.responses.map((r) => [r.respondent.key, r.answer])));
    all = `<h2 class="section">Alle besvarelser</h2><table class="all"><thead><tr><th>Respondent</th>${questions.map((q) => `<th title="${esc(q.title)}">${esc(q.number || q.title)}</th>`).join('')}</tr></thead><tbody>${respondents
      .map((r) => `<tr><td>${esc(r.name)}</td>${maps.map((m) => `<td>${esc(m.get(r.key) ?? '')}</td>`).join('')}</tr>`)
      .join('')}</tbody></table>`;
  }
  return `<!doctype html>
<html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(results.title || 'Spørgeskema')} – resultater</title><style>${CSS}</style></head>
<body>
<h1>${esc(results.title || 'Spørgeskema')}</h1>
<p class="meta">${meta.map((m) => `<span>${m}</span>`).join('')}</p>
<div class="cards">${cards.join('')}</div>
${isFiltered(filter) ? `<p class="filter">Filter: ${esc(describeFilter(results, filter))} – ${respondents.length} respondenter</p>` : ''}
${results.questions.map((q) => questionHtml(q, keys)).join('\n')}
${all}
<footer>Eksporteret fra Lectiomizer ${esc(stamp(madeAt))}</footer>
</body></html>`;
}

// ------------------------------------------------------------ dispatch

export const FORMATS: Record<ExportFormat, { label: string; hint: string; ext: string; type: string }> = {
  pdf: { label: 'PDF', hint: 'Rapport med diagrammer – vælg “Gem som PDF”', ext: 'pdf', type: 'application/pdf' },
  html: { label: 'HTML-rapport', hint: 'Én fil, åbner i enhver browser', ext: 'html', type: 'text/html;charset=utf-8' },
  'csv-responses': { label: 'CSV – alle besvarelser', hint: 'Én række pr. respondent, til Excel og Sheets', ext: 'csv', type: 'text/csv;charset=utf-8' },
  'csv-summary': { label: 'CSV – optælling', hint: 'Antal og procent pr. svarmulighed', ext: 'csv', type: 'text/csv;charset=utf-8' },
  markdown: { label: 'Markdown', hint: 'Til noter, Notion, Obsidian eller en AI', ext: 'md', type: 'text/markdown;charset=utf-8' },
  json: { label: 'JSON', hint: 'Alle data, til egne analyser', ext: 'json', type: 'application/json;charset=utf-8' },
};

export function render(format: Exclude<ExportFormat, 'pdf'>, results: QuestionnaireResults, options: ExportOptions): string {
  switch (format) {
    case 'html': return toHtml(results, options);
    case 'csv-responses': return toCsvResponses(results, options);
    case 'csv-summary': return toCsvSummary(results, options);
    case 'markdown': return toMarkdown(results, options);
    case 'json': return toJson(results, options);
  }
}
