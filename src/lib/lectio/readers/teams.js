// Hold (teams). Lectio lists them in two steps:
//   FindSkema.aspx?type=hold            one link per subject (…&fag=<id>), the
//                                       code in a .findskema-symbol span ("MA" Matematik)
//   FindSkema.aspx?type=hold&fag=<id>   the subject's holds under an <h4>, each a link to
//                                       SkemaNy.aspx?type=holdelement&holdelementid=<id>
// A hold's members are on subnav/members.aspx?holdelementid=…&showteachers=1&showstudents=1:
// one table row per teacher/student with photo, initials or "class nr", first and last name.
// A hold's activities are on aktivitet/AktivitetListe2.aspx?holdelementid=…: one table row per
// module with week, forløb, the lesson brick, title/note and homework/other content.
import { text } from '../page-data.js';
import { ReaderError, parseTooltip, readLesson, splitLines } from './util.js';

const listRoot = doc => doc.querySelector('[id$="listecontainer"]') || doc.querySelector('#contenttable, [id$="_Content"]') || doc.body;

function parse(href) {
  try { return new URL(href); } catch { return null; }
}

/** holdelementid of a SkemaNy.aspx?type=holdelement link, else null. */
export function teamId(href) {
  const url = parse(href);
  if (!url || !/\/skemany\.aspx$/i.test(url.pathname)) return null;
  const type = (url.searchParams.get('type') || '').toLowerCase();
  return type === 'holdelement' ? url.searchParams.get('holdelementid') : null;
}

/** The subjects on FindSkema.aspx?type=hold: [{ id, code, name, href }]. */
export function readTeamSubjects(doc) {
  const out = new Map();
  for (const a of listRoot(doc).querySelectorAll('a[href]')) {
    const url = parse(a.href);
    if (!url || !/\/findskema\.aspx$/i.test(url.pathname)) continue;
    const id = url.searchParams.get('fag');
    if (!id || (url.searchParams.get('type') || '').toLowerCase() !== 'hold' || out.has(id)) continue;
    const symbol = a.querySelector('.findskema-symbol');
    const code = text(symbol);
    const name = text({ textContent: Array.from(a.childNodes).filter(n => n !== symbol).map(n => n.textContent).join(' ') }) || code;
    out.set(id, { id, code, name, href: a.href });
  }
  return Array.from(out.values());
}

/** The holds on a subject's page: [{ id, name, href, heading }] (heading = the <h4> above it). */
export function readTeamList(doc) {
  const out = new Map();
  const root = listRoot(doc);
  let heading = '';
  // Walk headings and links in document order so each hold gets the heading above it.
  for (const el of root.querySelectorAll('h1, h2, h3, h4, h5, a[href]')) {
    if (el.tagName !== 'A') {
      heading = text(el);
      continue;
    }
    const id = teamId(el.href);
    const name = text(el);
    if (id && name && !out.has(id)) out.set(id, { id, name, href: el.href, heading });
  }
  return Array.from(out.values());
}

/** "Holdet L1a1 MA - Skema - Lectio - TEC" → "L1a1 MA" (groups: "Gruppen L Skakklubben - …"). */
export function readTeamTitle(doc) {
  const heading = text(doc.querySelector('#s_m_HeaderContent_MainTitle, [id$="MainTitle"]'));
  // The page's own section ("Skema", "Lærere og elever") is the last " - " part;
  // names can hold " - " themselves ("L Festudvalget - elever").
  const source = (heading || (doc.title || '').replace(/\s+-\s+Lectio\b[\s\S]*$/, '')).trim();
  const m = source.match(/^(?:Holdet|Gruppen)\s+(.+)\s+-\s+[^-]+$/);
  return m ? m[1].trim() : '';
}

/** Groups are holdelements too; Lectio titles their pages "Gruppen …" instead of "Holdet …". */
export function isGroupPage(doc) {
  const heading = text(doc.querySelector('#s_m_HeaderContent_MainTitle, [id$="MainTitle"]'));
  return /^\s*Gruppen\s/.test(heading || doc.title || '');
}

function personLink(row) {
  for (const a of row.querySelectorAll('a[href]')) {
    const url = parse(a.href);
    if (!url || !/\/skemany\.aspx$/i.test(url.pathname)) continue;
    const elev = url.searchParams.get('elevid');
    const laerer = url.searchParams.get('laererid');
    if (elev) return { kind: 'elev', id: elev, a };
    if (laerer) return { kind: 'laerer', id: laerer, a };
  }
  return null;
}

/**
 * Teachers and students of a hold: { title, teachers, students }, each
 * { kind, id, card, name, firstName, lastName, code, photo, line }.
 * `code` is the teacher's initials or the student's "class nr"; `line` the student's studieretning.
 */
export function readTeamMembers(doc) {
  const table = doc.querySelector('table[id$="laerereleverpanel_alm_gv"]') || doc.querySelector('table.lf-grid, table.ls-table-layout2');
  const teachers = [];
  const students = [];
  if (table) {
    const headers = Array.from(table.rows[0]?.cells || []).map(c => text(c).toLowerCase());
    const col = (re, fallback) => {
      const i = headers.findIndex(h => re.test(h));
      return i >= 0 ? i : fallback;
    };
    const cId = col(/^id$/, 2);
    const cFirst = col(/^fornavn$/, 3);
    const cLast = col(/^efternavn$/, 4);
    const cLine = col(/studieretning/, 5);
    const seen = new Set();
    for (const row of Array.from(table.rows).slice(1)) {
      const link = personLink(row);
      if (!link || seen.has(`${link.kind}:${link.id}`)) continue;
      seen.add(`${link.kind}:${link.id}`);
      const cells = row.cells;
      const firstName = text(cells[cFirst]) || text(link.a);
      const lastName = text(cells[cLast]);
      const img = row.querySelector('img[src*="GetImage" i]');
      const card = row.querySelector('[data-lectiocontextcard]')?.getAttribute('data-lectiocontextcard') || '';
      const member = {
        kind: link.kind,
        id: link.id,
        card,
        name: [firstName, lastName].filter(Boolean).join(' '),
        firstName,
        lastName,
        code: text(cells[cId]),
        photo: img ? img.src : null,
        line: link.kind === 'elev' ? text(cells[cLine]) : '',
      };
      (link.kind === 'laerer' ? teachers : students).push(member);
    }
  }
  return { title: readTeamTitle(doc), isGroup: isGroupPage(doc), teachers, students };
}

/** Ugens nummer "2026-51" → { year: 2026, week: 51 }. */
function readWeek(value) {
  const m = (value || '').match(/(\d{4})\s*-\s*(\d{1,2})/);
  return m ? { year: +m[1], week: +m[2] } : null;
}

/**
 * A hold's activities (AktivitetListe2.aspx): { mode, modes, modeField, rows }.
 * `modes` are the "Vis kun aktuelle / Vis nuværende skoleår / Vis alle skoleår" choices
 * (a postback on `modeField`). Each row: { week, phase, absid, href, date, module, room,
 * status, start, end, title, note, items: [{ label, href, homework }] }.
 */
export function readTeamActivities(doc) {
  const select = doc.querySelector('select[name$="activityDisplayMode"]');
  const modes = select ? Array.from(select.options).map(o => ({ value: o.value, label: text(o) })) : [];
  const mode = select ? (select.querySelector('option[selected]') || select.options[select.selectedIndex])?.value || '' : '';
  const table = doc.querySelector('table[id$="actContentList_aaGV"]') || doc.querySelector('table.ls-activity-content-highlight');
  if (!table && !select) throw new ReaderError('Fandt ikke holdets aktiviteter');
  const rows = [];
  for (const row of table ? Array.from(table.rows) : []) {
    const link = row.querySelector('td.ls-activity-col a.s2skemabrik, td.ls-activity-col a[href*="aktivitetforside" i]');
    if (!link) continue;
    const lesson = readLesson(link);
    const tip = parseTooltip(link.getAttribute('data-tooltip') || '');
    const cells = Array.from(row.cells);
    const phaseLink = cells[1]?.querySelector('a[href]');
    const noteCell = row.querySelector('td.ls-titlenote-col');
    const title = noteCell ? Array.from(noteCell.querySelectorAll('strong, b')).map(text).filter(Boolean).join(' ') : '';
    let note = '';
    if (noteCell) {
      const rest = noteCell.cloneNode(true);
      rest.querySelectorAll('strong, b').forEach(n => n.remove());
      note = splitLines(rest).join('\n');
    }
    const items = Array.from(row.querySelectorAll('td.ls-homework-col a[href]')).map(a => {
      const src = a.querySelector('img')?.getAttribute('src') || '';
      return { label: text(a), href: a.href, homework: /homework/i.test(src) && !/not-homework/i.test(src) };
    }).filter(i => i.label);
    let absid = '';
    try { absid = new URL(link.href).searchParams.get('absid') || ''; } catch { /* no href */ }
    rows.push({
      week: readWeek(text(cells[0])),
      phase: phaseLink ? { label: text(phaseLink), href: phaseLink.href } : null,
      absid,
      href: lesson.href,
      date: lesson.date,
      module: lesson.module,
      room: lesson.room,
      teachers: lesson.teachers,
      status: lesson.status,
      start: tip?.start || null,
      end: tip?.end || null,
      title,
      note,
      items,
    });
  }
  return { mode, modes, modeField: select?.getAttribute('name') || '', rows };
}
