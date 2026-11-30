// Synthetic Dokumenter pages with the markup shape of the real ones
// (DokumentOversigt.aspx, dokumentrediger.aspx, DokumentFolderRediger.aspx)
// and invented content.
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const master = (base, title, body, action, scripts = '') => `<!doctype html><html><head><title>${esc(title)} - Lectio</title>
<meta name="msapplication-starturl" content="${base}forside.aspx?elevid=9"></head><body>
<form method="post" action="${action}" id="aspnetForm"><input type="hidden" name="__EVENTTARGET" id="__EVENTTARGET" value=""><input type="hidden" name="__EVENTARGUMENT" id="__EVENTARGUMENT" value=""><input type="hidden" name="__VIEWSTATEX" value="x">
<div id="s_m_mastermenu"><a href="${base}forside.aspx">Forside</a><a href="${base}logout.aspx">Log ud</a></div>
<div class="ls-content-container"><div id="MainTitle" class="maintitle">${esc(title)}</div><div id="contenttable" class="ls-content">${body}</div></div>
<input type="hidden" name="masterfootervalue" value="X1!ÆØÅ"></form>${scripts}</body></html>`;

export const OWN = 'S9__';
export const NEWEST = 'S9__5';
export const TEAM = 'H501__';
export const ACTIVITIES = 'H501__6';
export const MATERIALS = 'H501__11';
export const SUB = 'H501_FH601_';
export const OWN_SUB = 'S9_FS701_';

// [id, title, icon, description, children]
export const folders = [
  [NEWEST, 'Nyeste dokumenter', 'newdocsfolder.gif', 'Seneste dokumenter som er ændret af andre end brugeren selv.', []],
  [OWN, 'Egne dokumenter', 'mydocfolder.gif', '', [[OWN_SUB, 'Noter', 'folder.gif', '', []]]],
  ['S9__2', 'Hold', 'folder.gif', '', [
    [TEAM, '3a Da', 'class.auto', '', [
      [ACTIVITIES, 'Aktiviteter', 'lesson.auto', 'Dokumenter fra holdets/gruppens lektioner og anden aktivitet.', []],
      [MATERIALS, 'Holdmaterialer', 'book.auto', '', []],
      [SUB, 'Romantikken', 'folder.gif', 'Romantikken Læs teksterne før timen', []],
    ]],
    ['H502__', '3a Ma', 'class.auto', '', [['H502__6', 'Aktiviteter', 'lesson.auto', 'Dokumenter fra holdets/gruppens lektioner og anden aktivitet.', []]]],
  ]],
];

const findFolder = (id, list = folders) => {
  for (const f of list) {
    if (f[0] === id) return f;
    const hit = findFolder(id, f[4]);
    if (hit) return hit;
  }
  return null;
};

function tree(list, current, depth = 0) {
  return list.map(([id, title, icon, description, children]) => {
    const chevron = children.length
      ? `<a class="TreeNode-sublist" href="#" lec-command="ltv-togglesublist"><img class="TreeNode-chevron" src="/lectio/img/chevron_right.auto"></a>`
      : `<img class="TreeNode-chevron" src="/lectio/img/dummy.png">`;
    const sub = children.length ? `<div style="display: none" lec-role="ltv-sublist">${tree(children, current, depth + 1)}</div>` : '';
    return `<div lec-role="treeviewnodecontainer" lec-node-id="${id}"><div class="TreeNode-container"><div class="TreeNode-indent" style="width:${depth * 20}px;"></div>${chevron}<a href="#" lec-command="ltv-selectnode" class="TreeNode${id === current ? ' selectedFolder' : ''}"><img class="TreeNode-icon" src="/lectio/img/${icon}"><div class="TreeNode-title"${description ? ` title="${esc(description)}"` : ''}>${esc(title)}</div> </a></div>${sub}</div>`;
  }).join(' ');
}

export const ownDocuments = [
  { id: 8001, name: 'Noter til eksamen.docx', by: ['Demo Elev (3a)', 'Demo Elev (3a)', 'U10', 'student'], date: '13/01-2026', size: '598,9 KB', comment: 'Samlet før sommer' },
  { id: 8002, name: 'Skitse.png', by: ['Anna Andersen (3a)', 'Anna (3a)', 'U11', 'student'], date: '02/03-2026', size: '1,2 MB', comment: '' },
  { id: 8003, name: 'Romantikken_Tidslinje.pptx', by: ['Demo Elev (3a)', 'Demo Elev (3a)', 'U10', 'student'], date: '07/11-2025', size: '36,9 KB', comment: '' },
];
export const newestDocuments = [
  { id: 8101, name: 'SOP-tidsplan - Skabelon.docx', by: ['Lene Madsen (lm)', 'lm', 'U20', 'teacher'], date: '19/11-2026', size: '17,0 KB', comment: '' },
  { id: 8102, name: 'Skrivehandlinger i SOP.pdf', by: ['Lene Madsen (lm)', 'lm', 'U20', 'teacher'], date: '19/11-2026', size: '1,3 MB', comment: 'Læs side 3-9' },
];
export const lessonDocuments = [
  { lesson: 'ti 5/5 2. modul', name: "Novellen 'Tyveri' i Radiator", size: '1,5 MB', href: 'lc/900/res/901' },
  { lesson: 'to 22/1 2. modul', name: 'Kronik_om_Beruselse.pptx', size: '1,3 MB', href: 'lc/902/res/903' },
  { lesson: 'fr 16/5 3. modul', name: 'Dansk stil i timerne med en meget lang titel der bliver kort...', size: '16,0 MB', href: 'lc/904/res/905' },
];

const th = (label, sort, title = '') => `<th class="OnlyDesktop" scope="col"><a class="tooltiphead"${title ? ` title="${title}"` : ''} href="javascript:__doPostBack('s$m$Content$Content$DocumentGridView','Sort$${sort}')">${label}</a></th>`;
const mobileTh = '<th class="nodisplay MobileTagForNoDisplayHeader" scope="col">&nbsp;</th>';
const mobileTd = (href, name) => `<td class="ls-mobile-fit-viewport OnlyMobile" align="left"><div class="document-list-container"><div class="document-list-filename"><a href="${href}">${esc(name)}</a></div></div></td>`;

function documentTable(base, folderId, docs, { select }) {
  const prev = `prevurl=DokumentOversigt.aspx%3ffolderid%3d${encodeURIComponent(folderId)}`;
  const head = `<tr class=" ">${select ? '<th id="s_m_Content_Content_DocumentGridView_ctl01_ctl07" class="OnlyDesktop" scope="col"><span class="tooltip" title="Markér / afmarkér alle"><input id="s_m_Content_Content_DocumentGridView_ctl01_ctl01" type="checkbox" name="s$m$Content$Content$DocumentGridView$ctl01$ctl01"></span></th>' : ''}${th('Filnavn', 'Name', 'Sorter efter filnavn')}${th('Kommentar', 'Comments')}${th('Ændret af', 'ChangedBy')}${th('Dato', 'UploadedDate')}${th('Størrelse', 'Bytes')}<th class="OnlyDesktop" scope="col"><span title="Klik for rediger dokument / vis detaljerede oplysninger.">Vis/Red.</span></th>${mobileTh}</tr>`;
  const rows = docs.map((d, i) => {
    const ctl = `ctl${String(i + 2).padStart(2, '0')}`;
    const href = `${base}dokumenthent.aspx?documentid=${d.id}`;
    const [full, short, card, role] = d.by;
    return `<tr>${select ? `<td class="OnlyDesktop" align="center"><input id="s_m_Content_Content_DocumentGridView_${ctl}_CheckDoc" type="checkbox" name="s$m$Content$Content$DocumentGridView$${ctl}$CheckDoc"></td>` : ''}<td class="noWrap OnlyDesktop"><a href="${href}"><img alt="" src="/lectio/img/doc.gif" class="noborder">&nbsp;${esc(d.name)}</a></td><td class="noWrap OnlyDesktop"> <span title="${esc(d.comment)}">${esc(d.comment.length > 20 ? d.comment.slice(0, 20) + '...' : d.comment)}</span> </td><td class="noWrap OnlyDesktop" data-lectiocontextcard="${card}"> <span class="textMid"> <span title="${esc(full)}" class="prepend-fonticon-${role}">${esc(short)}</span> </span> </td><td class="noWrap OnlyDesktop">${d.date}</td><td class="noWrap OnlyDesktop" align="right">${d.size}</td><td class="noWrap OnlyDesktop" align="center"><a href="${base}dokumentrediger.aspx?dokumentid=${d.id}&amp;${prev}"><img alt="" src="/lectio/img/editdoc.gif" class="noborder"></a></td>${mobileTd(href, d.name)}</tr>`;
  }).join('');
  return `<table id="s_m_Content_Content_DocumentGridView_ctl00" class="ls-table-layout5 lf-grid"><tbody>${head}${rows}</tbody></table>`;
}

function lessonTable(base, docs) {
  const head = `<tr class=" "><th class="OnlyDesktop" scope="col"><a href="javascript:__doPostBack('s$m$Content$Content$DocumentGridView','Sort$StartDateTime')">Dato</a></th>${th('Filnavn', 'Name', 'Sorter efter filnavn')}${th('Kommentar', 'Comments')}<th class="OnlyDesktop" scope="col"><a href="javascript:__doPostBack('s$m$Content$Content$DocumentGridView','Sort$Bytes')">Størrelse</a></th>${mobileTh}</tr>`;
  const rows = docs.map(d => `<tr><td class="noWrap OnlyDesktop">${d.lesson}</td><td class="noWrap OnlyDesktop"><a href="${base}${d.href}"><img alt="" src="/lectio/img/doc.gif" class="noborder">&nbsp;${esc(d.name)}</a></td><td class="noWrap OnlyDesktop"> <span title=""></span> </td><td class="noWrap OnlyDesktop" align="right">${d.size}</td>${mobileTd(base + d.href, d.name)}</tr>`).join('');
  return `<table id="s_m_Content_Content_DocumentGridView_ctl00" class="ls-table-layout5 lf-grid"><tbody>${head}${rows}</tbody></table>`;
}

const noRecord = message => `<table class="ls-table-layout5 lf-grid" id="s_m_Content_Content_DocumentGridView"><tbody><tr><td colspan="9"><div class="noRecord">${message}</div></td></tr></tbody></table>`;
const toolbarButton = (id, icon, label, enabled) => `<div class="buttontext"><a href="#" data-role="button"${enabled ? ` onclick="__doPostBack('s$m$Content$Content$${id}',''); return false;"` : ' disabled="disabled" onclick="return false;"'} id="s_m_Content_Content_${id}"><span class="ls-fonticon">${icon}</span>${label}</a></div>`;

/** DokumentOversigt.aspx for one folder (`search` shows Lectio's search result instead). */
export function folderPage(base = '/lectio/123/', { folder = OWN, search = '' } = {}) {
  const node = findFolder(folder) || findFolder(OWN);
  const [id, title, icon, description] = node;
  const own = id === OWN || id === OWN_SUB || id === SUB;
  let table;
  if (search) table = documentTable(base, id, [...ownDocuments, ...newestDocuments].filter(d => d.name.toLowerCase().includes(search.toLowerCase())), { select: true });
  else if (id === OWN) table = documentTable(base, id, ownDocuments, { select: true });
  else if (id === NEWEST) table = documentTable(base, id, newestDocuments, { select: false });
  else if (id === ACTIVITIES) table = lessonTable(base, lessonDocuments);
  else if (id === SUB) table = documentTable(base, id, newestDocuments.slice(0, 1), { select: true });
  else if (id === OWN_SUB) table = noRecord('Ingen tilgængelige dokumenter i mappen.');
  else table = noRecord('Der kan ikke lægges dokumenter i denne mappe.');
  const subfolders = id === OWN || id === OWN_SUB ? [[OWN, '\\'], [OWN_SUB, 'Noter']] : id === SUB ? [['H501__', '\\'], [SUB, 'Romantikken']] : [[id, '\\']];
  const body = `<div class="ls-lectiofilepicker-container">
<div id="s_m_Content_Content_FolderTreeViewContainer" class="lectiofilepicker-foldertree-col"><div id="s_m_Content_Content_FolderTreeView"> ${tree(folders, id)} </div></div>
<div class="lectiofilepicker-foldercontent-col">
<div class="ls-std-rowblock"><div></div><div id="s_m_Content_Content_searchInputDiv"><input id="s_m_Content_Content_searchJustThisFolderCb" type="checkbox" name="s$m$Content$Content$searchJustThisFolderCb" checked="checked"><label for="s_m_Content_Content_searchJustThisFolderCb">Søg kun i aktuel mappe</label>
<span class="nowrap"><input name="s$m$Content$Content$SearchTb$tb" type="text" id="s_m_Content_Content_SearchTb_tb"${search ? ` value="${esc(search)}"` : ''}></span>
<div class="buttonoutlined"><a href="#" data-role="button" onclick="__doPostBack('s$m$Content$Content$SearchBtn',''); return false;" id="s_m_Content_Content_SearchBtn"><span class="ls-fonticon">search</span>Søg</a></div></div></div>
<div class="ls-std-rowblock ls-std-toolbar-filled"><div class="noWrap">${toolbarButton('CreateNewDocumentBtn', 'upload', 'Ny fil', own)} ${toolbarButton('CreateNewFolderBtn', 'folder', 'Ny mappe', own)} ${toolbarButton('EditFolderBtn', 'edit', 'Rediger mappe', id === OWN_SUB || id === SUB)}
${own ? `<span id="s_m_Content_Content_FolderSelect"><select name="s$m$Content$Content$FolderSelect$ctl03">${subfolders.map(([v, l], i) => `<option${i === 0 ? ' selected="selected"' : ''} value="${v}">${esc(l)}</option>`).join('')}</select></span>${toolbarButton('MoveToFolderBtn', 'move_item', 'Flyt', true)}` : ''}</div></div>
<div><h1><img id="s_m_Content_Content_SelectedFolderIcon" src="/lectio/img/${icon}"><span><span id="s_m_Content_Content_FolderLabel" class="documentFolderContentTitle">${esc(title)}</span></span></h1></div>
<div style="font-size: 0.9em; margin-top: 0.4em" class="infoText">${esc(description)}</div>
<div id="printfoldercontent"><div class="ls-table-wrapper">${table}</div></div>
</div></div>`;
  return master(base, 'Dokumenter', body, `DokumentOversigt.aspx?folderid=${encodeURIComponent(id)}`);
}

const DATASETS = base => `<script>Autocomplete.registerDataSetUrl('bcteacher_1_y2026', '${base}cache/DropDown.aspx?type=bcteacher&afdeling=1&subcache=y2026');
Autocomplete.registerDataSetUrl('bcstudent_1_y2026', '${base}cache/DropDown.aspx?type=bcstudent&afdeling=1&subcache=y2026');
Autocomplete.registerDataSetUrl('bchold_1_y2026', '${base}cache/DropDown.aspx?type=bchold&afdeling=1&subcache=y2026');
Autocomplete.registerDataSetUrl('favorites', '${base}cache/DropDown.aspx?type=favorites&afdeling=1');</script>`;

/** Lectio's DropDown.aspx lists for the "Tilknyt dokument til" search. */
export const directoryLists = {
  bcteacher: { items: [['Lene Madsen (lm)', 'T20', 0, 0, '', 0, 1, 'lm', 'Lene Madsen'], ['Thomas Nielsen (tn)', 'T21', 0, 0, '', 0, 1, 'tn', 'Thomas Nielsen']] },
  bcstudent: { items: [['Anna Andersen (3a 01)', 'S11', 0, 0, '', 0, 1, '', ''], ['Bo Christensen (3a 02)', 'S12', 0, 0, '', 0, 1, '', '']] },
  bchold: { items: [['3a Da', 'H501', 0, 0, '', 0, 1, '', ''], ['3a Ma', 'H502', 0, 0, '', 0, 1, '', '']] },
};

const affRow = (i, { card, name, team, canEdit, editDisabled, folderOptions }) => {
  const ctl = `ctl${String(i + 2).padStart(2, '0')}`;
  const box = `<input id="m_Content_AffiliationsGV_${ctl}_AllowEditCheckBox" type="checkbox" name="m$Content$AffiliationsGV$${ctl}$AllowEditCheckBox"${canEdit ? ' checked="checked"' : ''}${editDisabled ? ' disabled="disabled"' : ''} />`;
  const folder = folderOptions ? `<span id="m_Content_AffiliationsGV_${ctl}_FolderBox"><a class="ClientButton"><img src="/lectio/img/folder.gif" /><span>\\ </span></a><select name="m$Content$AffiliationsGV$${ctl}$FolderBox$ctl03" style="width:160px;display:none;">${folderOptions.map(([v, l, sel]) => `<option${sel ? ' selected="selected"' : ''} value="${v}">${esc(l)}</option>`).join('')}</select></span>` : '';
  return `<tr><td class="nowrap" data-lectioContextCard="${card}">${team ? '<img alt="" src="/lectio/img/class.auto" class="noborder" />&nbsp;' : ''}<span data-lectioContextCard="${card}">${esc(name)}</span></td><td class="nowrap textCenter"><label class="OnlyMobile label-medium">Kan redigere: </label> ${editDisabled ? `<span class="aspNetDisabled">${box}</span>` : box}</td><td class="nowrap"><span class="textMid">${folder}</span></td><td class="noprint"><span class="ls-gv-btns-horizontal"><div class="buttonicon"><a href="#" data-role="button" onclick="javascript:__doPostBack('m$Content$AffiliationsGV','DEL$${i}'); return false;"><span class="ls-fonticon">close</span></a></div></span></td></tr>`;
};

/**
 * dokumentrediger.aspx: `id` for an existing document (editable: the student's
 * own), `folder` for Lectio's "Ny fil" (`chosen`: after a file was chosen).
 */
/** @param {string} [base] @param {{ id?: number, folder?: string | null, editable?: boolean, chosen?: string | null }} [options] */
export function documentPage(base = '/lectio/123/', { id = 8001, folder = null, editable = true, chosen = null } = {}) {
  const doc = [...ownDocuments, ...newestDocuments].find(d => d.id === id);
  const isNew = !!folder;
  const name = isNew ? chosen || '' : doc.name;
  const fileLink = isNew
    ? `<div class="buttonlink" title="Vis dokument"><a href="#" data-role="button" disabled="disabled" onclick="return false;" id="m_Content_GetDocumentlink"><span class="ls-fonticon">description</span>${esc(name)}</a></div>`
    : `<div class="buttonlink"><a href="${base}dokumenthent.aspx?documentid=${id}" data-role="button" title="Vis dokument" id="m_Content_GetDocumentlink"><span class="ls-fonticon">description</span>${esc(name)}</a></div>`;
  const dis = editable ? '' : ' disabled="disabled"';
  const affiliations = isNew
    ? [{ card: 'S9', name: 'Demo Elev (3a)', canEdit: true, editDisabled: true, folderOptions: [[OWN, '\\', true], [OWN_SUB, 'Noter', false]] }]
    : editable
      ? [{ card: 'S11', name: 'Anna Andersen (3a)', canEdit: false }, { card: 'S9', name: 'Demo Elev (3a)', canEdit: true, folderOptions: [[OWN, '\\', true], [OWN_SUB, 'Noter', false]] }, { card: 'H501', name: '3a Da', team: true, canEdit: false, folderOptions: [['H501__', '\\', false], [SUB, 'Romantikken', true]] }]
      : [{ card: 'H501', name: '3a Da', team: true, canEdit: false, editDisabled: true }, { card: 'T20', name: 'Lene Madsen (lm)', canEdit: true, editDisabled: true }];
  const body = `<div class="ls-mobile-content-fullwidth ls-document-edit"><div class="ls-tabs4"><div class="lectioTabContent">
<section class="lf-island"><div role="heading" class="islandHeaderContainer"><span class="islandHeader">Dokument</span></div><div id="m_Content_Dokument_pa" class="islandContent">
<table class="ls-std-table-inputlist"><tr><th>Fil:</th><td>${fileLink}</td></tr>
${editable ? `<tr id="m_Content_uploadnewfilerow"><th> </th><td><div id="m_Content_docChooser_panel" class="lectiofilepicker-uploadfile"><div class="buttonfilledtonal"><a href="#" data-role="button" onclick="return m_Content_docChooser_activate(); return false;" id="m_Content_docChooser_choosedocBtn">Vælg dokument</a></div></div></td></tr>` : ''}
<tr><th>Størrelse:</th><td>${isNew ? (chosen ? '3 B' : '') : doc.size}</td></tr>
<tr><th>Oprettet:</th><td>${isNew ? '' : `<span data-lectioContextCard="U10">${esc(doc.by[0])}</span>`}</td></tr>
<tr><th>Ændret:</th><td>${isNew ? '' : `13/1-2026 20:35 af <span data-lectioContextCard="S9">${esc(doc.by[0])}</span>`}</td></tr>
<tr><th class="textTop">Kommentar:</th><td><span class="nowrap"><textarea name="m$Content$EditDocComments$tb" rows="3" cols="60" maxlength="1000"${dis} id="m_Content_EditDocComments_tb">${esc(isNew ? '' : doc.comment)}</textarea><span id="m_Content_EditDocComments_av" class="alert validator"><span id="m_Content_EditDocComments_lv" class="alert" style="display:none;">Teksten må maksimalt være 1000 tegn lang</span></span></span></td></tr>
<tr><th>Offentlig:</th><td class="attention textMid">${editable ? '' : '<span class="aspNetDisabled">'}<input id="m_Content_EditDocIsPublic" type="checkbox" name="m$Content$EditDocIsPublic"${!isNew && id === 8001 ? ' checked="checked"' : ''}${dis} /><label for="m_Content_EditDocIsPublic"> Kan ses af anonyme brugere</label>${editable ? '' : '</span>'}</td></tr>
</table></div></section>
<section class="lf-island"><div role="heading" class="islandHeaderContainer"><span class="islandHeader">Tilknytninger</span></div><div id="m_Content_DocumentAffiliationsIsland_pa" class="islandContent">
<div class="ls-table-wrapper"><table class="ls-table-layout2 maxW ls-document-affiliations lf-grid" id="m_Content_AffiliationsGV"><tr class=" "><th scope="col">Navn</th><th scope="col"><span>Kan redigere</span></th><th scope="col"><div>Mappe</div></th><th class="noprint" scope="col">&nbsp;</th></tr>${affiliations.map((a, i) => affRow(i, a)).join('')}</table></div>
${editable ? `<p><div class="ls-label-block">Tilknyt dokument til:</div><div class="ls-searchbox-container"><span><input name="m$Content$EditDocRelatedAddDD$inp" type="text" id="m_Content_EditDocRelatedAddDD_inp" placeholder="Søg: Lærer, elev, hold, gruppe" /></span></div></p>` : ''}
</div></section></div></div></div>
<div id="fixedBlock"><div class="ls-std-rowblock"><div class="nowrap">${editable && !isNew ? `<div class="buttontext"><a href="#" data-role="button" title="Slet" onclick="if (!window.confirm('Er du sikker?')) { return false; } __doPostBack('m$Content$SaveButtonsRow$db','Delete'); return false;" id="m_Content_SaveButtonsRow_db">Slet</a></div>` : ''}</div><div class="nowrap">
<div class="buttonfilledtonal"><a href="#" data-role="button" onclick="WebForm_DoPostBackWithOptions(new WebForm_PostBackOptions(&quot;m$Content$SaveButtonsRow$svbtn&quot;, &quot;&quot;, true, &quot;&quot;, &quot;&quot;, false, true)); return false;" id="m_Content_SaveButtonsRow_svbtn">Gem</a></div>
<div class="buttonoutlined"><a href="${base}DokumentOversigt.aspx?folderid=${encodeURIComponent(folder || OWN)}" data-role="button" data-rolevariant="cancel" id="m_Content_SaveButtonsRow_cbtn">Annuller</a></div>
<div class="buttonoutlined"><a href="#" data-role="button" onclick="WebForm_DoPostBackWithOptions(new WebForm_PostBackOptions(&quot;m$Content$SaveButtonsRow$abtn&quot;, &quot;&quot;, true, &quot;&quot;, &quot;&quot;, false, true)); return false;" id="m_Content_SaveButtonsRow_abtn">Anvend</a></div>
</div></div></div>
<input type="hidden" name="m$Content$docChooser$selectedDocumentId" id="m_Content_docChooser_selectedDocumentId" />
<input type="hidden" name="m$Content$EditDocRelatedAddDD$inpid" id="m_Content_EditDocRelatedAddDD_inpid" />`;
  const action = isNew ? `./dokumentrediger.aspx?folderid=${encodeURIComponent(folder)}` : `./dokumentrediger.aspx?dokumentid=${id}`;
  return master(base, 'Rediger Dokument', body, action, editable ? DATASETS(base) : '');
}

/** DokumentFolderRediger.aspx: `id` to edit a folder, `parent` to create one in it. */
/** @param {string} [base] @param {{ id?: string | null, parent?: string, invalid?: boolean }} [options] */
export function folderEditPage(base = '/lectio/123/', { id = null, parent = OWN, invalid = false } = {}) {
  const node = id ? findFolder(id) : null;
  const root = (id || parent).startsWith('H501') ? 'H501__' : OWN;
  const options = root === OWN ? [[OWN, '\\'], [OWN_SUB, 'Noter']] : [['H501__', '\\'], [SUB, 'Romantikken']];
  const selected = id ? root : parent;
  const body = `<section class="lf-island"><div role="heading" class="islandHeaderContainer"><span class="islandHeader">${id ? 'Rediger Mappe' : 'Opret Mappe'}</span></div><div id="m_Content_FolderDetailIsland_pa" class="islandContent">
<table class="ls-std-table-inputlist textTop"><tr><th>Mappenavn:</th><td><span class="nowrap"><input name="m$Content$EditFolderName$tb" type="text"${node ? ` value="${esc(node[1])}"` : ''} maxlength="50" id="m_Content_EditFolderName_tb" /><span id="m_Content_EditFolderName_av" class="alert validator"><span class="alert validator">★</span> <span id="m_Content_EditFolderName_rv" class="alert"${invalid ? '' : ' style="display:none;"'}>Mappenavn skal udfyldes</span><span id="m_Content_EditFolderName_lv" style="display:none;">Teksten må maksimalt være 50 tegn lang</span></span></span></td></tr>
<tr><th>Kommentar:</th><td><textarea name="m$Content$EditFolderComments" rows="3" cols="60" id="m_Content_EditFolderComments">${node ? esc(node[3]) : ''}</textarea></td></tr>
<tr class="textMid"><th>Offentlig:</th><td class="attention"><input id="m_Content_EditFolderIsPublic" type="checkbox" name="m$Content$EditFolderIsPublic" /><label for="m_Content_EditFolderIsPublic"> Kan ses af anonyme brugere</label></td></tr>
<tr><th>Placering:</th><td><span id="m_Content_FolderBox"><a class="ClientButton"><img src="/lectio/img/folder.gif" /><span>\\ </span></a><select name="m$Content$FolderBox$ctl03" id="m_Content_FolderBox_ctl03" style="width:160px;display:none;">${options.map(([v, l]) => `<option${v === selected ? ' selected="selected"' : ''} value="${v}">${esc(l)}</option>`).join('')}</select></span></td></tr>
</table></div></section>
<div class="ls-std-rowblock"><div>${id ? `<div class="buttonoutlined"><a href="#" data-role="button" onclick="if (!window.confirm('Er du sikker på, at du vil slette denne mappe?')) { return false; } __doPostBack('m$Content$EditFolderDeleteButton',''); return false;" id="m_Content_EditFolderDeleteButton"><span class="ls-fonticon">delete</span>Slet</a></div>` : ''}</div>
<div><span id="m_Content_SaveButtonsRow"><div class="buttonfilledtonal"><a href="#" data-role="button" onclick="WebForm_DoPostBackWithOptions(new WebForm_PostBackOptions(&quot;m$Content$SaveButtonsRow$svbtn&quot;, &quot;&quot;, true, &quot;&quot;, &quot;&quot;, false, true)); return false;" id="m_Content_SaveButtonsRow_svbtn">Gem</a></div>
<div class="buttonoutlined"><a href="${base}DokumentOversigt.aspx?folderid=${encodeURIComponent(id || parent)}" data-role="button" data-rolevariant="cancel" id="m_Content_SaveButtonsRow_cbtn">Annuller</a></div></span></div></div>`;
  const action = id ? `./DokumentFolderRediger.aspx?folderid=${encodeURIComponent(id)}` : `./DokumentFolderRediger.aspx?parentfolderid=${encodeURIComponent(parent)}`;
  return master(base, id ? 'Rediger Mappe' : 'Opret Mappe', body, action);
}
