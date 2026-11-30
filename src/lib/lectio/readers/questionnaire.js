// Spørgeskemaer: the overview (spoergeskema/spoergeskema_rapport.aspx) and the
// answer page (spoergeskema/spoergeskema_besvar.aspx?id=…).
//
// Lectio has four question types: Overskrift (a section heading with text),
// Åbent svar (a textarea), Ét svar (a radio list) and Flere svar (checkboxes).
// Answering posts the page back with "Gem" (a draft only the student sees) or
// "Indsend" (final: the owner sees it and it can no longer be changed).
import { text } from '../page-data.js';
import { inlineScripts } from '../client';
import { ReaderError, parseLectioDate, readRows } from './util.js';

const idOf = href => {
  try { return new URL(href).searchParams.get('id'); } catch { return null; }
};

function rowsOf(doc, suffix) {
  const table = doc.querySelector(`table[id$="${suffix}"]`);
  return table ? readRows(table).rows : null;
}

const date = cell => {
  const value = text(cell);
  return { text: value, date: parseLectioDate(value) };
};

export function readQuestionnaires(doc) {
  const open = rowsOf(doc, 'SpørgeskemaerÅbneForSvarGV');
  if (!open) throw new ReaderError('Listen over spørgeskemaer blev ikke fundet');
  const reports = rowsOf(doc, 'SpørgeskemaerÅbneForRapporteringGV') || [];
  const own = rowsOf(doc, 'EgneSpørgeskemaerGV') || [];
  const linkIn = (cell, pattern) => Array.from(cell?.querySelectorAll('a[href]') || []).find(a => pattern.test(a.getAttribute('href')))?.href || null;
  const create = doc.querySelector('a[id$="opretBtn"][href]');
  return {
    open: open.map(({ cells }) => {
      const href = linkIn(cells.Titel, /spoergeskema_besvar\.aspx/i);
      const deadline = date(cells.Svarfrist);
      return {
        id: idOf(href), href, title: text(cells.Titel), owner: text(cells.Ejer),
        // A context card on the owner (T… teacher, S… student) when Lectio links one.
        ownerId: (cells.Ejer?.querySelector('[data-lectiocontextcard]')?.getAttribute('data-lectiocontextcard') || '').trim(),
        anonymous: /^ja$/i.test(text(cells.Anonym)), deadline: deadline.date, deadlineText: deadline.text,
      };
    }),
    reports: reports.map(({ cells }) => {
      const href = linkIn(cells.Titel, /spoergeskemarapportering\.aspx/i);
      return {
        id: idOf(href), href, title: text(cells.Titel), owner: text(cells.Ejer),
        deadline: date(cells.Svarfrist).date, releases: date(cells.Frigives).date, expires: date(cells['Udløber']).date,
      };
    }),
    own: own.map(({ row, cells }) => {
      // The edit link only lives in the (mobile) title cell; the desktop title links to the results.
      const edit = Array.from(row.querySelectorAll('a[href]')).find(a => /spoergeskema_rediger\.aspx/i.test(a.getAttribute('href')));
      const href = linkIn(cells.Titel, /spoergeskemarapportering\.aspx/i);
      return {
        id: idOf(href || edit?.href), title: text(cells.Titel), href, editHref: edit ? edit.href : null,
        deadline: date(cells.Svarfrist).date, releases: date(cells.Frigives).date, expires: date(cells['Udløber']).date,
      };
    }),
    createHref: create ? create.href : null,
  };
}

// "1.2 Hvor ofte …" → { number: "1.2", title: "Hvor ofte …" }
export function splitHeading(value) {
  const m = value.match(/^(\d+(?:\.\d+)*)\.?\s+(.*)$/);
  return m ? { number: m[1], title: m[2] } : { number: '', title: value };
}

function readInfo(doc) {
  const info = {};
  for (const row of Array.from(doc.querySelectorAll('[id$="InfoTable"] tr'))) {
    const label = text(row.querySelector('th')).replace(/:$/, '').toLocaleLowerCase('da');
    const value = text(row.querySelector('td'));
    if (/^titel/.test(label)) info.title = value;
    else if (/^ejer/.test(label)) info.owner = value;
    else if (/^anonym/.test(label)) info.anonymous = /^ja$/i.test(value);
  }
  return info;
}

function labelFor(input) {
  const label = input.labels?.[0] || (input.nextElementSibling?.tagName === 'LABEL' ? input.nextElementSibling : null);
  return text(label?.querySelector('.questionnaireanswer') || label);
}

function readQuestion(row, index) {
  const heading = row.querySelector('h1, h2, h3, h4');
  const { number, title } = splitHeading(text(heading));
  const textNode = row.querySelector('.ls-questionnaire-question-text');
  const base = { key: `q${index}`, number, title, level: heading?.tagName === 'H2' ? 1 : 2, text: text(textNode) || textNode?.querySelector('img') ? textNode : null };

  const textarea = row.querySelector('textarea[name]');
  if (textarea) return { ...base, kind: 'text', name: textarea.getAttribute('name'), value: textarea.value ?? textarea.textContent ?? '' };

  const radios = Array.from(row.querySelectorAll('input[type="radio"][name]'));
  if (radios.length) {
    const checked = radios.find(r => r.hasAttribute('checked') || r.checked);
    return {
      ...base, kind: 'single', name: radios[0].getAttribute('name'),
      options: radios.map(r => ({ value: r.getAttribute('value') ?? '', label: labelFor(r) })),
      value: checked ? checked.getAttribute('value') ?? '' : null,
    };
  }

  const boxes = Array.from(row.querySelectorAll('input[type="checkbox"][name]'));
  if (boxes.length) {
    return {
      ...base, kind: 'multi',
      options: boxes.map(b => ({ name: b.getAttribute('name'), label: labelFor(b), checked: b.hasAttribute('checked') || !!b.checked })),
    };
  }

  // Unknown input types: say so instead of silently dropping the question.
  if (row.querySelector('input:not([type="hidden"]), select')) return { ...base, kind: 'unsupported' };
  return { ...base, kind: 'info' };
}

export function readQuestionnaire(doc) {
  const grid = doc.querySelector('table[id$="questionnairegv"]');
  if (!grid) throw new ReaderError('Spørgeskemaet blev ikke fundet');
  const rows = Array.from(grid.rows).filter(row => row.querySelector(':scope > td'));
  const submit = doc.querySelector('a[id$="answercompletebt"]');
  const save = doc.querySelector('a[id$="answerbt"]');
  const info = readInfo(doc);
  return {
    id: idOf(doc.URL),
    title: info.title || text(doc.querySelector('#MainTitle')).replace(/^Besvar spørgeskema\s*-\s*/i, ''),
    owner: info.owner || '',
    anonymous: !!info.anonymous,
    questions: rows.map((row, i) => readQuestion(row, i)),
    // Without Lectio's buttons the questionnaire can only be read (already sent, closed, or a template).
    actions: submit || save ? { submit, save } : null,
  };
}

/**
 * "Indsend" with unanswered questions does not send: Lectio answers with the
 * same page plus a script that asks "Ikke alle spørgsmål er besvarede …" and,
 * on OK, posts back again with the argument "xxconfirmed_". Returns that
 * second postback (and the question) when the page asks, else null.
 */
export function submitConfirmation(doc) {
  for (const source of inlineScripts(doc)) {
    const m = source.match(/confirm\(\s*'((?:[^'\\]|\\.)*)'\s*\)\s*\)\s*\{[\s\S]*?WebForm_PostBackOptions\(\s*["']([^"']*answercompletebt)["']\s*,\s*["']([^"']*)["']/);
    if (m) return { message: m[1].replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'), target: m[2], argument: m[3] };
  }
  return null;
}

/** True for a fetched page that is a Spørgeskema answer page. */
export function isAnswerPage(doc) {
  return /spoergeskema_besvar\.aspx/i.test(doc.URL) && !!doc.querySelector('table[id$="questionnairegv"]');
}

// ------------------------------------------------------------ results
// spoergeskema/spoergeskemarapportering.aspx?id=… – what the owner and the
// recipients of a released questionnaire see: the response counts, and per
// question the distribution (choice questions) plus every respondent's answer
// (hidden behind "Vis svar" in Lectio, but always in the page).

/** A cell's text with Lectio's <br> line breaks kept (newlines in the markup are only whitespace). */
function multilineText(node) {
  if (!node) return '';
  const clone = node.cloneNode(true);
  clone.querySelectorAll('br').forEach(br => br.replaceWith('\u2028'));
  return (clone.textContent || '')
    .replace(/\u00ad/g, '')
    .replace(/[^\S\u2028]+/g, ' ')
    .split('\u2028').map(line => line.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

const num = value => {
  const n = parseFloat(String(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

function readStats(doc) {
  const table = doc.querySelector('table[id$="questionnairestattable"]');
  if (!table) return null;
  const rows = Array.from(table.rows).slice(1).map(row => {
    const cells = Array.from(row.cells).filter(c => c.tagName === 'TD');
    return {
      label: text(row.querySelector('th')),
      enrolled: num(text(cells[0])), submitted: num(text(cells[1])), submittedInclLeft: num(text(cells[2])), // Non-anonymous: the cell also holds an Excel button, the count is in the tooltip span.
      notAnswered: num(text(cells[3]?.querySelector('[id$="noanswer_tooltip"]') || cells[3])),
    };
  });
  const total = rows.find(r => /^i alt/i.test(r.label)) || null;
  return { groups: rows.filter(r => r !== total), total };
}

function readResultInfo(doc) {
  const info = {};
  for (const row of Array.from(doc.querySelectorAll('.ls-std-table-inputlist tr'))) {
    const label = text(row.querySelector('th')).replace(/:$/, '').toLocaleLowerCase('da');
    const cell = row.querySelector('td');
    const value = text(cell);
    if (/^titel/.test(label)) info.title = value;
    else if (/^ejer/.test(label)) {
      info.owner = value;
      info.ownerId = (cell?.querySelector('[data-lectiocontextcard]')?.getAttribute('data-lectiocontextcard') || '').trim();
    } else if (/besvarelse/.test(label)) info.answering = value;
    else if (/rapportering/.test(label)) info.reporting = value;
  }
  return info;
}

/** Split "Gang, Offentlig transport" into the option labels it is made of (labels may hold commas). */
export function splitChoices(value, labels) {
  const out = [];
  let rest = value.trim();
  const sorted = [...labels].filter(Boolean).sort((a, b) => b.length - a.length);
  while (rest) {
    const hit = sorted.find(l => rest === l || rest.startsWith(l + ','));
    if (!hit) return value.trim() ? [...out, ...rest.split(/,\s*/)] : out;
    out.push(hit);
    rest = rest.slice(hit.length).replace(/^,\s*/, '');
  }
  return out;
}

function readRespondent(row) {
  const cells = Array.from(row.cells);
  const card = cells[0]?.querySelector('[data-lectiocontextcard]');
  const name = text(cells[0]);
  const code = text(cells[1]);
  const group = text(cells[2]);
  const anonymous = /^anonym$/i.test(group);
  return {
    respondent: {
      key: card?.getAttribute('data-lectiocontextcard')?.trim() || name,
      name, code, group: anonymous ? '' : group, anonymous,
      role: anonymous ? null : /^lærer$/i.test(group) ? 'teacher' : 'student',
    },
    answer: multilineText(cells[3]),
  };
}

function readResultQuestion(heading, body, index) {
  const { number, title } = splitHeading(text(heading));
  const dist = body?.querySelector('table[id$="_raptbl"]');
  const entries = body?.querySelector('table[id$="_rapenttbl"]');
  const options = [];
  let unanswered = null;
  for (const row of Array.from(dist?.rows || [])) {
    const label = text(row.querySelector('th'));
    const tds = Array.from(row.cells).filter(c => c.tagName === 'TD');
    const count = num(text(tds[1]));
    const percent = num(text(tds[2]));
    if (/^ubesvaret$/i.test(label) && row === dist.rows[dist.rows.length - 1]) unanswered = { count, percent };
    else options.push({ label, count, percent });
  }
  // The question text is what is left of the body without the tables and the expander.
  let textNode = null;
  if (body) {
    const clone = body.cloneNode(true);
    clone.querySelectorAll('table, [id^="hs"], .lc-expander-link, [id$="_exp"], input').forEach(n => n.remove());
    while (clone.lastChild?.nodeName === 'BR') clone.lastChild.remove();
    if (text(clone) || clone.querySelector('img')) textNode = clone;
  }
  const responses = entries ? Array.from(entries.rows).filter(r => r.cells.length >= 4).map(readRespondent) : [];
  const kind = options.length ? 'choice' : entries ? 'text' : 'info';
  const labels = options.map(o => o.label);
  // A multi-answer question lets respondents pick several: the shares add up to more than 100 %.
  const multiple = kind === 'choice' && (options.reduce((s, o) => s + o.percent, 0) + (unanswered?.percent || 0) > 100.5 || responses.some(r => splitChoices(r.answer, labels).length > 1));
  return {
    key: `r${index}`, number, title, level: kind === 'info' && !number.includes('.') ? 1 : 2, text: textNode,
    kind, multiple, options, unanswered,
    responses: responses.map(r => ({ ...r, choices: kind === 'choice' ? splitChoices(r.answer, labels) : [] })),
  };
}

export function readQuestionnaireResults(doc) {
  const area = doc.querySelector('#printAnswersArea');
  const stats = readStats(doc);
  if (!area && !stats) throw new ReaderError('Resultaterne blev ikke fundet');
  const info = readResultInfo(doc);
  const questions = [];
  const headings = Array.from(area?.querySelectorAll(':scope > h2') || []);
  headings.forEach((h, i) => {
    let body = h.nextElementSibling;
    if (body && body.tagName !== 'DIV') body = null;
    questions.push(readResultQuestion(h, body, i));
  });
  const anonymous = questions.some(q => q.responses.some(r => r.respondent.anonymous))
    || !!doc.querySelector('[id$="noanswer_tooltip"][title*="anonym" i]');
  const linkOf = sel => doc.querySelector(sel)?.href || null;
  return {
    id: idOf(doc.URL),
    title: info.title || text(doc.querySelector('#MainTitle')).replace(/^Spørgeskema\s*-\s*/i, ''),
    owner: info.owner || '', ownerId: info.ownerId || '',
    answering: info.answering || '', reporting: info.reporting || '',
    anonymous, stats, questions,
    links: {
      questionnaire: linkOf('a[id$="showspoergeskemaBtn"]'),
      excelAll: linkOf('a[id$="excelAlleSvarBtn"]'),
      excelMatrix: linkOf('a[id$="excelMatrixBtn"]'),
    },
  };
}
