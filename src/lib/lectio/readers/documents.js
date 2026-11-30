// Readers for Lectio's Dokumenter: the overview (DokumentOversigt.aspx) with
// its folder tree and the open folder's files, a document's own page
// (dokumentrediger.aspx: details, comment, sharing, replace and delete) and a
// folder's page (DokumentFolderRediger.aspx: create, rename, move, delete).
import { text } from '../page-data.js';
import { iconLabel, noRecordText, parseLectioDate, readRows, ReaderError } from './util.js';
import { postbackTarget } from '../client';

const ICONS = [
  [/newdocsfolder/i, 'newest'],
  [/mydocfolder/i, 'own'],
  [/lesson/i, 'activities'],
  [/book/i, 'materials'],
  [/class/i, 'team'],
];
const iconKind = img => {
  const src = img?.getAttribute('src') || '';
  return ICONS.find(([re]) => re.test(src))?.[1] || 'folder';
};

const enabled = el => !!el && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true';
const fieldName = el => el?.getAttribute('name') || null;
const nodeId = el => el?.getAttribute('lec-node-id') || '';

// Lectio often repeats the folder's name in front of its description
// ("Litteraturhistoriske perioder Læg jeres power point …"), or gives the name alone.
function describe(hint, title) {
  const value = (hint || '').replace(/\s+/g, ' ').trim();
  if (!value || value === title) return '';
  return value.startsWith(title + ' ') ? value.slice(title.length + 1).trim() : value;
}

function readNode(container) {
  const row = container.querySelector(':scope > .TreeNode-container');
  const titleEl = row?.querySelector('.TreeNode-title');
  const sub = container.querySelector(':scope > [lec-role="ltv-sublist"]');
  const children = sub ? Array.from(sub.querySelectorAll(':scope > [lec-role="treeviewnodecontainer"]')).map(readNode) : [];
  const title = text(titleEl);
  return {
    id: nodeId(container),
    title,
    description: describe(titleEl?.getAttribute('title'), title),
    kind: iconKind(row?.querySelector('.TreeNode-icon')),
    selected: !!row?.querySelector('.TreeNode.selectedFolder'),
    children,
  };
}

/** The folder tree in Lectio's left column: top-level folders with their sub-folders. */
export function readFolderTree(root) {
  if (!root) return [];
  return Array.from(root.querySelectorAll(':scope > [lec-role="treeviewnodecontainer"]')).map(readNode);
}

const docId = href => {
  if (!href) return null;
  try {
    const q = new URL(href).searchParams;
    return q.get('documentid') || q.get('dokumentid');
  } catch { return null; }
};

// "Oscar Fær (L3d)" shown, "Oscar Færgemann Vejgaard (L3d)" in the title.
function readPerson(cell) {
  if (!cell) return null;
  const span = cell.querySelector('span[title]');
  const short = text(span || cell);
  if (!short) return null;
  const card = cell.closest('[data-lectiocontextcard]') || cell.querySelector('[data-lectiocontextcard]');
  return {
    short,
    full: span?.getAttribute('title')?.trim() || short,
    id: card?.getAttribute('data-lectiocontextcard') || null,
    teacher: !!span?.className.includes('teacher'),
  };
}

function readDocumentRow({ row, cells }) {
  const link = cells.Filnavn?.querySelector('a[href]');
  if (!link) return null;
  const href = link.href;
  const edit = cells['Vis/Red.']?.querySelector('a[href]');
  const editHref = edit ? edit.href : null;
  const dateText = text(cells.Dato);
  const date = parseLectioDate(dateText);
  const box = row.querySelector('input[type="checkbox"][name$="CheckDoc"]');
  const comment = cells.Kommentar;
  return {
    id: docId(editHref) || docId(href),
    name: text(link),
    href,
    editHref,
    comment: comment ? (comment.querySelector('span[title]')?.getAttribute('title')?.trim() || text(comment)) : '',
    changedBy: readPerson(cells['Ændret af']),
    date,
    // In "Aktiviteter" the date column is the lesson the file belongs to ("ti 5/5 2. modul").
    lesson: !date && dateText ? dateText : '',
    size: text(cells['Størrelse']),
    select: fieldName(box),
  };
}

const button = (doc, suffix) => doc.querySelector(`[id$="${suffix}"]`);
const action = (doc, suffix) => {
  const el = button(doc, suffix);
  return enabled(el) ? postbackTarget(el) : null;
};

/** DokumentOversigt.aspx: the folder tree and the open folder's files. */
export function readDocumentFolder(doc) {
  const treeRoot = doc.querySelector('[id$="FolderTreeView"]');
  const content = doc.querySelector('.lectiofilepicker-foldercontent-col') || doc.querySelector('#contenttable');
  const grid = content?.querySelector('#printfoldercontent table');
  if (!treeRoot || !grid) throw new ReaderError('Dokumentoversigten blev ikke fundet');
  const tree = readFolderTree(treeRoot);
  const selected = treeRoot.querySelector('.TreeNode.selectedFolder')?.closest('[lec-role="treeviewnodecontainer"]');
  let id = nodeId(selected);
  if (!id) {
    try { id = new URL(doc.URL).searchParams.get('folderid') || ''; } catch { /* keep '' */ }
  }
  const { labels, rows } = readRows(grid);
  const documents = rows.map(readDocumentRow).filter(Boolean);
  const search = doc.querySelector('input[id$="SearchTb_tb"]');
  const thisFolder = doc.querySelector('input[id$="searchJustThisFolderCb"]');
  const searchButton = button(doc, 'Content_SearchBtn');
  const move = doc.querySelector('select[name$="FolderSelect$ctl03"]') || doc.querySelector('[id$="FolderSelect"] select');
  const moveButton = action(doc, 'MoveToFolderBtn');
  return {
    id,
    title: text(content.querySelector('[id$="FolderLabel"]')) || text(selected?.querySelector('.TreeNode-title')),
    description: describe(text(content.querySelector('.infoText')), text(content.querySelector('[id$="FolderLabel"]'))),
    tree,
    columns: labels.filter(Boolean),
    documents,
    empty: documents.length ? null : noRecordText(grid),
    canUpload: !!action(doc, 'CreateNewDocumentBtn'),
    canCreateFolder: !!action(doc, 'CreateNewFolderBtn'),
    canEditFolder: !!action(doc, 'EditFolderBtn'),
    move: moveButton && move ? {
      ...moveButton,
      field: fieldName(move),
      options: Array.from(move.querySelectorAll('option')).map(o => ({ value: o.getAttribute('value') || '', label: text(o) })),
    } : null,
    search: search && searchButton ? {
      field: fieldName(search),
      value: search.getAttribute('value') || '',
      thisFolder: fieldName(thisFolder),
      ...postbackTarget(searchButton),
    } : null,
  };
}

/** The text of the row in a Lectio input list whose heading starts with `label`. */
function infoRow(table, label) {
  const th = Array.from(table?.querySelectorAll('tr > th') || []).find(el => text(el).replace(/:$/, '') === label);
  return th?.parentElement?.querySelector('td') || null;
}

// Lectio's validators show their message once a check fails; hidden ones carry display:none.
function errors(root) {
  return Array.from(root.querySelectorAll('span.alert, .ls-message-error, .errorMessage'))
    .filter(el => !el.querySelector('span.alert') && text(el) && text(el) !== '★')
    .filter(el => !/display:\s*none/i.test(el.getAttribute('style') || '') && !el.closest('[style*="display:none"], [style*="display: none"]'))
    .map(el => text(el));
}

function readFolderSelect(select) {
  if (!select) return null;
  const options = Array.from(select.querySelectorAll('option')).map(o => ({
    value: o.getAttribute('value') || '',
    label: text(o),
    selected: o.hasAttribute('selected'),
  }));
  return { field: fieldName(select), options, value: options.find(o => o.selected)?.value ?? options[0]?.value ?? '' };
}

const KIND = { S: 'student', T: 'teacher', H: 'team', U: 'user', G: 'group' };

function readAffiliations(table, editable) {
  if (!table) return [];
  return Array.from(table.rows).flatMap(tr => {
    const cells = Array.from(tr.cells);
    if (!cells.length || cells[0].tagName === 'TH') return [];
    const card = cells[0].querySelector('[data-lectiocontextcard]') || cells[0];
    const id = card.getAttribute('data-lectiocontextcard') || cells[0].getAttribute('data-lectiocontextcard') || '';
    const box = tr.querySelector('input[type="checkbox"][name$="AllowEditCheckBox"]');
    const remove = Array.from(tr.querySelectorAll('a')).map(a => postbackTarget(a)).find(t => t?.argument?.startsWith('DEL$')) || null;
    return [{
      id,
      name: text(card),
      kind: KIND[id[0]] || 'other',
      canEdit: { field: fieldName(box), checked: !!box?.hasAttribute('checked'), disabled: !enabled(box) },
      folder: readFolderSelect(tr.querySelector('select')),
      remove: editable ? remove : null,
    }];
  });
}

// "prevurl=DokumentOversigt.aspx?folderid=…": the folder the page was opened from.
function folderFromPrev(params) {
  const prev = params.get('prevurl');
  if (!prev) return null;
  try { return new URL(prev, 'https://x/').searchParams.get('folderid'); } catch { return null; }
}

/** dokumentrediger.aspx: one document, or a new one (?folderid=…) before it is saved. */
export function readDocumentEdit(doc) {
  const root = doc.querySelector('.ls-document-edit');
  const table = root?.querySelector('[id$="Dokument_pa"] .ls-std-table-inputlist') || root?.querySelector('.ls-std-table-inputlist');
  if (!root || !table) throw new ReaderError('Dokumentet blev ikke fundet');
  const params = new URL(doc.URL).searchParams;
  const fileLink = doc.querySelector('[id$="GetDocumentlink"]');
  const rawHref = fileLink?.getAttribute('href') || '';
  const fileName = fileLink ? iconLabel(fileLink) : '';
  const comment = doc.querySelector('textarea[id$="EditDocComments_tb"]');
  const isPublic = doc.querySelector('input[id$="EditDocIsPublic"]');
  const editable = enabled(comment);
  const chooserField = doc.querySelector('input[name$="docChooser$selectedDocumentId"]');
  const chooserName = fieldName(chooserField);
  const add = doc.querySelector('input[id$="EditDocRelatedAddDD_inp"]');
  const addId = doc.querySelector('input[name$="EditDocRelatedAddDD$inpid"]');
  const changed = infoRow(table, 'Ændret');
  const changedPerson = changed?.querySelector('[data-lectiocontextcard]');
  const cancel = doc.querySelector('[id$="SaveButtonsRow_cbtn"]');
  const id = params.get('dokumentid');
  return {
    id,
    isNew: !id,
    folderId: params.get('folderid') || folderFromPrev(params),
    file: fileName ? { name: fileName, href: rawHref && !rawHref.startsWith('#') ? fileLink.href : null } : null,
    size: text(infoRow(table, 'Størrelse')),
    created: text(infoRow(table, 'Oprettet')),
    changed: changed ? {
      date: parseLectioDate(text(changed)),
      text: text(changed),
      by: text(changedPerson),
    } : null,
    editable,
    comment: { field: fieldName(comment), value: (comment?.textContent || '').trim() },
    isPublic: { field: fieldName(isPublic), checked: !!isPublic?.hasAttribute('checked'), disabled: !enabled(isPublic) },
    chooser: editable && chooserName && doc.querySelector('[id$="docChooser_choosedocBtn"]')
      ? { field: chooserName, target: chooserName.replace(/\$selectedDocumentId$/, ''), argument: 'documentId' }
      : null,
    affiliations: readAffiliations(doc.querySelector('table[id$="AffiliationsGV"]'), editable),
    add: add && addId ? { input: fieldName(add), id: fieldName(addId), target: fieldName(addId) } : null,
    save: enabled(button(doc, 'SaveButtonsRow_svbtn')) && editable ? postbackTarget(button(doc, 'SaveButtonsRow_svbtn')) : null,
    apply: enabled(button(doc, 'SaveButtonsRow_abtn')) && editable ? postbackTarget(button(doc, 'SaveButtonsRow_abtn')) : null,
    remove: enabled(button(doc, 'SaveButtonsRow_db')) ? postbackTarget(button(doc, 'SaveButtonsRow_db')) : null,
    back: cancel?.getAttribute('href') ? cancel.href : null,
    errors: errors(root),
  };
}

/** DokumentFolderRediger.aspx: a new folder (?parentfolderid=…) or an existing one (?folderid=…). */
export function readFolderEdit(doc) {
  const name = doc.querySelector('input[id$="EditFolderName_tb"]');
  if (!name) throw new ReaderError('Mappen blev ikke fundet');
  const params = new URL(doc.URL).searchParams;
  const comment = doc.querySelector('textarea[id$="EditFolderComments"]');
  const isPublic = doc.querySelector('input[id$="EditFolderIsPublic"]');
  const placement = readFolderSelect(doc.querySelector('select[name$="FolderBox$ctl03"]'));
  const cancel = doc.querySelector('[id$="SaveButtonsRow_cbtn"]');
  const content = doc.querySelector('#contenttable') || doc.body;
  return {
    id: params.get('folderid'),
    parentId: params.get('parentfolderid'),
    isNew: !params.get('folderid'),
    title: text(doc.querySelector('[id$="FolderDetailIsland_pa"]')?.closest('section')?.querySelector('.islandHeader')),
    name: { field: fieldName(name), value: name.getAttribute('value') || '', max: Number(name.getAttribute('maxlength')) || 50 },
    comment: { field: fieldName(comment), value: (comment?.textContent || '').trim() },
    isPublic: { field: fieldName(isPublic), checked: !!isPublic?.hasAttribute('checked'), disabled: !enabled(isPublic) },
    placement,
    save: postbackTarget(button(doc, 'SaveButtonsRow_svbtn')),
    remove: enabled(button(doc, 'EditFolderDeleteButton')) ? postbackTarget(button(doc, 'EditFolderDeleteButton')) : null,
    back: cancel?.getAttribute('href') ? cancel.href : null,
    errors: errors(content),
  };
}
