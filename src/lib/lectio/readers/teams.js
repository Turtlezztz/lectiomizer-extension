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
  return { title: readTeamTitle(doc), isGroup: isGroupPage(doc), holdId: readHoldId(doc), messageFolder: readMessageFolder(doc), ...readHoldTabs(doc), teachers, students };
}

/** Ugens nummer "2026-51" → { year: 2026, week: 51 }. */
function readWeek(value) {
  const m = (value || '').match(/(\d{4})\s*-\s*(\d{1,2})/);
  return m ? { year: +m[1], week: +m[2] } : null;
}

/**
 * A hold's activities (AktivitetListe2.aspx): { mode, modes, modeField, rows }.
 * `modes` are the "Vis kun aktuelle / Vis nuværende skoleår / Vis alle skoleår" choices
 * (a postback on `modeField`). Each row: { week, absid, href, date, module, room,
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
      return { label: splitLines(a).join('\n'), href: a.href, homework: /homework/i.test(src) && !/not-homework/i.test(src) };
    }).filter(i => i.label);
    let absid = '';
    try { absid = new URL(link.href).searchParams.get('absid') || ''; } catch { /* no href */ }
    rows.push({
      week: readWeek(text(cells[0])),
      absid,
      href: lesson.href,
      date: lesson.date,
      module: lesson.module,
      room: lesson.room,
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

/**
 * The hold's own id (not the holdelement id): Dokumenter, Bøger and Beskeder are
 * addressed by it. Read from Lectio's hold tabs (DokumentOversigt.aspx?holdid=…,
 * BD/HoldReservations.aspx?HoldID=…).
 */
export function readHoldId(doc) {
  for (const a of holdTabs(doc)) {
    const url = parse(a.href);
    if (!url) continue;
    const path = url.pathname.toLowerCase();
    const id = (/dokumentoversigt\.aspx$/.test(path) && url.searchParams.get('holdid'))
      || (/holdreservations\.aspx$/.test(path) && (url.searchParams.get('HoldID') || url.searchParams.get('holdid')));
    if (id && /^\d+$/.test(id)) return id;
  }
  return null;
}

const holdTabs = doc => doc.querySelectorAll('[id$="subnavigator_generic_tr"] a[href], .ls-subnav1 a[href]');

/** Which of Dokumenter and Bøger Lectio shows on the hold: a hold can have one without the other. */
export function readHoldTabs(doc) {
  const has = re => Array.from(holdTabs(doc)).some(a => re.test(parse(a.href)?.pathname || ''));
  return { hasDocuments: has(/dokumentoversigt\.aspx$/i), hasBooks: has(/holdreservations\.aspx$/i) };
}

/** The hold's message folder: the `mappeid` of Lectio's Beskeder tab (not assumed to be the hold id). */
export function readMessageFolder(doc) {
  for (const a of holdTabs(doc)) {
    const url = parse(a.href);
    if (url && /beskeder2\.aspx$/i.test(url.pathname) && url.searchParams.get('mappeid')) return url.searchParams.get('mappeid');
  }
  return null;
}

// "01-11-2024" → "2024-11-01"
const isoDay = value => {
  const m = (value || '').match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/**
 * Every period in a cell: "01-11-2024 - 24-11-2024 06-01-2025 - 09-02-2025" →
 * [{ start, end }, …]. Either end can be missing.
 */
function readPeriods(value) {
  const found = Array.from(value.matchAll(/(?:(\d{1,2}-\d{1,2}-\d{4})\s+)?[-–—](?:\s+(\d{1,2}-\d{1,2}-\d{4}))?/g))
    .filter(m => m[1] || m[2])
    .map(m => ({ start: isoDay(m[1]), end: isoDay(m[2]) }));
  const only = isoDay(value);
  return found.length || !only ? found : [{ start: only, end: null }];
}

/** Number in Danish notation ("10,00", "-38,1%") or null when empty. */
const num = value => {
  // Danish numbers: "1.234,5". A dot before exactly three digits groups thousands; the comma is the decimal point.
  const t = (value || '').replace(/\s|%/g, '').replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.');
  return t && !Number.isNaN(+t) ? +t : null;
};

/**
 * Holdets forløb (studieplan/forloebsliste.aspx?holdelementid=…):
 * [{ id, title, href, periods: [{ start, end }], estimate, modules }], dates as "YYYY-MM-DD".
 * A forløb can have several periods (Lectio sorts the column by "PhaseIntervalFirstStartDate").
 */
export function readPhaseList(doc) {
  const table = doc.querySelector('table[id$="forloebGV"]');
  if (!table) {
    if (!doc.querySelector('#contenttable, [id$="titlelbl"]')) throw new ReaderError('Fandt ikke holdets forløb');
    return [];
  }
  const out = [];
  for (const row of Array.from(table.rows)) {
    const link = row.querySelector('a[href*="phaseid" i]');
    if (!link) continue;
    const cells = Array.from(row.cells);
    let id = '';
    try { id = new URL(link.href).searchParams.get('phaseid') || ''; } catch { /* keep empty */ }
    out.push({ id, title: text(link), href: link.href, periods: readPeriods(text(cells[1])), estimate: num(text(cells[2])), modules: num(text(cells[3])) });
  }
  return out;
}

/** Holdets materialer (MaterialOverview.aspx?holdelementid=…): [{ title, type, bookDepot, comment }]. */
export function readMaterials(doc) {
  const table = doc.querySelector('table[id$="MaterialsStudents"]') || doc.querySelector('[id$="Materiallist_pa"] table');
  if (!table) {
    if (!doc.querySelector('[id$="Materiallist_pa"], #contenttable')) throw new ReaderError('Fandt ikke holdets materialer');
    return [];
  }
  const head = Array.from(table.rows).find(r => r.querySelector('th'));
  const labels = head ? Array.from(head.cells).map(c => text(c).toLowerCase()) : [];
  const col = (re, fallback) => {
    const i = labels.findIndex(l => re.test(l));
    return i >= 0 ? i : fallback;
  };
  const [cTitle, cType, cDepot, cComment] = [col(/titel/, 0), col(/type/, 1), col(/bogdepot/, 2), col(/bemærk/, 3)];
  return Array.from(table.rows).filter(r => r !== head && r.querySelector('td') && !r.querySelector('.noRecord')).map(r => {
    const cells = Array.from(r.cells);
    return { title: text(cells[cTitle]), type: text(cells[cType]), bookDepot: /^ja$/i.test(text(cells[cDepot])), comment: text(cells[cComment]) };
  }).filter(m => m.title);
}

/**
 * Modulregnskab (subnav/modulregnskab.aspx?holdelementid=…): the hold's row and one per
 * teacher, each { name, taught: { held, planned }, other: { held, planned }, total, norm, deviation },
 * plus Lectio's footnotes.
 */
export function readModuleAccount(doc) {
  const table = doc.querySelector('table[id$="afholdtelektionertbl"]');
  if (!table) {
    if (!doc.querySelector('[id$="Modulregnskab_pa"], #contenttable')) throw new ReaderError('Fandt ikke modulregnskabet');
    return { hold: null, teachers: [], notes: [] };
  }
  const rows = Array.from(table.rows).filter(r => !r.querySelector('th') && r.cells.length >= 6).map(r => {
    const c = Array.from(r.cells).map(cell => text(cell));
    return {
      name: c[0],
      indented: !!r.cells[0].querySelector('.IndentedBlock'),
      unassigned: !!r.cells[0].querySelector('i'),
      taught: { held: num(c[1]), planned: num(c[2]) },
      other: { held: num(c[3]), planned: num(c[4]) },
      total: num(c[5]),
      norm: num(c[6]),
      deviation: num(c[7]),
    };
  });
  const hold = rows.find(r => !r.indented) || null;
  const teachers = rows.filter(r => r.indented && !r.unassigned).map(({ indented, unassigned, ...r }) => r);
  const notes = Array.from(table.parentElement?.querySelectorAll('.ls-card-filled li') || []).map(li => text(li)).filter(Boolean);
  if (hold) { delete hold.indented; delete hold.unassigned; }
  return { hold, teachers, notes };
}
