// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { appRoute } from '@/lib/lectio/paths';
import {
  docKind, filterDocuments, findFolders, formFields, initialForm, openFor, pathTo, readDocument, readFolder, readFolderForm, sizeBytes, sortDocuments,
} from '@/features/documents/model';
import { parseDirectory, sourcesFromHtml } from '@/features/messages/model';
import {
  ACTIVITIES, MATERIALS, NEWEST, OWN, OWN_SUB, SUB, TEAM, directoryLists, documentPage, folderEditPage, folderPage,
} from '../scripts/documents-fixture.mjs';

const ROOT = 'https://www.lectio.dk/lectio/123/';
const folder = (opts: Parameters<typeof folderPage>[1] = {}) =>
  readFolder(parseDocument(folderPage('/lectio/123/', opts), `${ROOT}DokumentOversigt.aspx?folderid=${encodeURIComponent(opts.folder ?? OWN)}`));
const documentDoc = (opts: Parameters<typeof documentPage>[1] = {}) =>
  parseDocument(
    documentPage('/lectio/123/', opts),
    opts.folder ? `${ROOT}dokumentrediger.aspx?folderid=${encodeURIComponent(opts.folder)}` : `${ROOT}dokumentrediger.aspx?dokumentid=${opts.id ?? 8001}`,
  );

describe('readDocumentFolder', () => {
  it('reads the folder tree with kinds, descriptions and the open folder', () => {
    const data = folder();
    expect(data.id).toBe(OWN);
    expect(data.title).toBe('Egne dokumenter');
    expect(data.tree.map((n) => [n.id, n.kind])).toEqual([
      [NEWEST, 'newest'],
      [OWN, 'own'],
      ['S9__2', 'folder'],
    ]);
    expect(data.tree[1].selected).toBe(true);
    expect(data.tree[1].children[0]).toMatchObject({ id: OWN_SUB, title: 'Noter' });
    const team = data.tree[2].children[0];
    expect(team).toMatchObject({ id: TEAM, title: '3a Da', kind: 'team' });
    expect(team.children.map((n) => n.kind)).toEqual(['activities', 'materials', 'folder']);
    expect(team.children[0].description).toBe('Dokumenter fra holdets/gruppens lektioner og anden aktivitet.');
    // The name repeated in front of the description is dropped.
    expect(team.children[2].description).toBe('Læs teksterne før timen');
  });

  it('reads own documents with who changed them, size, comment and the move controls', () => {
    const data = folder();
    expect(data.documents).toHaveLength(3);
    expect(data.documents[0]).toMatchObject({
      id: '8001',
      name: 'Noter til eksamen.docx',
      comment: 'Samlet før sommer',
      size: '598,9 KB',
      lesson: '',
      changedBy: { short: 'Demo Elev (3a)', full: 'Demo Elev (3a)', id: 'U10', teacher: false },
      select: 's$m$Content$Content$DocumentGridView$ctl02$CheckDoc',
    });
    expect(data.documents[0].date).toEqual(new Date(2026, 0, 13));
    expect(data.documents[0].href).toBe(`${ROOT}dokumenthent.aspx?documentid=8001`);
    expect(data.documents[0].editHref).toMatch(/dokumentrediger\.aspx\?dokumentid=8001/);
    expect(data).toMatchObject({ canUpload: true, canCreateFolder: true, canEditFolder: false });
    expect(data.move).toMatchObject({ target: 's$m$Content$Content$MoveToFolderBtn', field: 's$m$Content$Content$FolderSelect$ctl03' });
    expect(data.move!.options.map((o) => o.value)).toEqual([OWN, OWN_SUB]);
    expect(data.search).toMatchObject({ target: 's$m$Content$Content$SearchBtn', field: 's$m$Content$Content$SearchTb$tb', value: '', thisFolder: 's$m$Content$Content$searchJustThisFolderCb' });
  });

  it('reads teachers as such in Nyeste dokumenter, without moving', () => {
    const data = folder({ folder: NEWEST });
    expect(data.documents[1]).toMatchObject({ name: 'Skrivehandlinger i SOP.pdf', comment: 'Læs side 3-9', select: null, changedBy: { short: 'lm', full: 'Lene Madsen (lm)', teacher: true } });
    expect(data.description).toBe('Seneste dokumenter som er ændret af andre end brugeren selv.');
    expect(data.move).toBeNull();
    expect(data.canUpload).toBe(false);
  });

  it('reads lesson files in Aktiviteter, which have no page of their own', () => {
    const data = folder({ folder: ACTIVITIES });
    expect(data.columns).toEqual(['Dato', 'Filnavn', 'Kommentar', 'Størrelse']);
    expect(data.documents[0]).toMatchObject({ id: null, editHref: null, lesson: 'ti 5/5 2. modul', date: null, changedBy: null, size: '1,5 MB' });
    expect(data.documents[0].href).toBe(`${ROOT}lc/900/res/901`);
  });

  it("reads Lectio's message for an empty folder", () => {
    expect(folder({ folder: MATERIALS })).toMatchObject({ documents: [], empty: 'Der kan ikke lægges dokumenter i denne mappe.', canUpload: false });
    expect(folder({ folder: OWN_SUB })).toMatchObject({ documents: [], empty: 'Ingen tilgængelige dokumenter i mappen.', canEditFolder: true });
  });

  it('reads a search result and the search text', () => {
    const data = folder({ search: 'sop' });
    expect(data.search?.value).toBe('sop');
    expect(data.documents.map((d) => d.name)).toEqual(['SOP-tidsplan - Skabelon.docx', 'Skrivehandlinger i SOP.pdf']);
  });
});

describe('readDocumentEdit', () => {
  it("reads the student's own document with its sharing", () => {
    const data = readDocument(documentDoc());
    expect(data).toMatchObject({
      id: '8001',
      isNew: false,
      file: { name: 'Noter til eksamen.docx', href: `${ROOT}dokumenthent.aspx?documentid=8001` },
      size: '598,9 KB',
      created: 'Demo Elev (3a)',
      editable: true,
      comment: { field: 'm$Content$EditDocComments$tb', value: 'Samlet før sommer' },
      isPublic: { field: 'm$Content$EditDocIsPublic', checked: true, disabled: false },
      chooser: { field: 'm$Content$docChooser$selectedDocumentId', target: 'm$Content$docChooser', argument: 'documentId' },
      add: { input: 'm$Content$EditDocRelatedAddDD$inp', id: 'm$Content$EditDocRelatedAddDD$inpid', target: 'm$Content$EditDocRelatedAddDD$inpid' },
      save: { target: 'm$Content$SaveButtonsRow$svbtn', argument: '' },
      apply: { target: 'm$Content$SaveButtonsRow$abtn', argument: '' },
      remove: { target: 'm$Content$SaveButtonsRow$db', argument: 'Delete' },
      errors: [],
    });
    expect(data.changed).toMatchObject({ text: '13/1-2026 20:35 af Demo Elev (3a)', by: 'Demo Elev (3a)' });
    expect(data.changed!.date).toEqual(new Date(2026, 0, 13, 20, 35));
    expect(data.affiliations.map((a) => [a.name, a.kind, a.canEdit.checked, a.remove?.argument])).toEqual([
      ['Anna Andersen (3a)', 'student', false, 'DEL$0'],
      ['Demo Elev (3a)', 'student', true, 'DEL$1'],
      ['3a Da', 'team', false, 'DEL$2'],
    ]);
    expect(data.affiliations[2].folder).toMatchObject({ field: 'm$Content$AffiliationsGV$ctl04$FolderBox$ctl03', value: SUB });
  });

  it("reads a teacher's document as read-only", () => {
    const data = readDocument(documentDoc({ id: 8101, editable: false }));
    expect(data).toMatchObject({ editable: false, chooser: null, add: null, save: null, apply: null, remove: null });
    expect(data.isPublic.disabled).toBe(true);
    expect(data.affiliations.every((a) => a.remove === null && a.canEdit.disabled)).toBe(true);
    expect(data.affiliations[1]).toMatchObject({ name: 'Lene Madsen (lm)', kind: 'teacher' });
  });

  it('reads a new document before and after a file is chosen', () => {
    const before = readDocument(documentDoc({ folder: OWN }));
    expect(before).toMatchObject({ id: null, isNew: true, folderId: OWN, file: null, remove: null });
    expect(before.save).toBeTruthy();
    const after = readDocument(documentDoc({ folder: OWN, chosen: 'opgave.pdf' }));
    expect(after.file).toEqual({ name: 'opgave.pdf', href: null });
    expect(after.size).toBe('3 B');
  });

  it('turns the form into postback fields like the browser would', () => {
    const data = readDocument(documentDoc());
    const form = initialForm(data);
    expect(form).toEqual({
      comment: 'Samlet før sommer',
      isPublic: true,
      canEdit: {
        'm$Content$AffiliationsGV$ctl02$AllowEditCheckBox': false,
        'm$Content$AffiliationsGV$ctl03$AllowEditCheckBox': true,
        'm$Content$AffiliationsGV$ctl04$AllowEditCheckBox': false,
      },
      folders: { 'm$Content$AffiliationsGV$ctl03$FolderBox$ctl03': OWN, 'm$Content$AffiliationsGV$ctl04$FolderBox$ctl03': SUB },
    });
    const changed = { ...form, comment: 'Ny', isPublic: false, canEdit: { ...form.canEdit, 'm$Content$AffiliationsGV$ctl02$AllowEditCheckBox': true } };
    const { fields, omit } = formFields(data, changed);
    expect(fields).toContainEqual(['m$Content$EditDocComments$tb', 'Ny']);
    expect(fields).toContainEqual(['m$Content$AffiliationsGV$ctl02$AllowEditCheckBox', 'on']);
    expect(fields).toContainEqual(['m$Content$AffiliationsGV$ctl04$FolderBox$ctl03', SUB]);
    expect(omit).toEqual(['m$Content$EditDocIsPublic', 'm$Content$AffiliationsGV$ctl04$AllowEditCheckBox']);
  });

  it('finds the search lists for sharing in the raw page', () => {
    const sources = sourcesFromHtml(documentPage('/lectio/123/'), `${ROOT}dokumentrediger.aspx?dokumentid=8001`);
    expect(sources.map((s) => s.kind)).toEqual(['bcteacher', 'bcstudent', 'bchold']);
    expect(parseDirectory(JSON.stringify(directoryLists.bchold), 'bchold')[0]).toMatchObject({ key: 'H501', title: '3a Da', kind: 'Hold' });
  });
});

describe('readFolderEdit', () => {
  it('reads a new folder', () => {
    const data = readFolderForm(parseDocument(folderEditPage('/lectio/123/', { parent: OWN }), `${ROOT}DokumentFolderRediger.aspx?parentfolderid=${OWN}`));
    expect(data).toMatchObject({ id: null, parentId: OWN, isNew: true, title: 'Opret Mappe', remove: null, errors: [] });
    expect(data.name).toEqual({ field: 'm$Content$EditFolderName$tb', value: '', max: 50 });
    expect(data.placement).toMatchObject({ field: 'm$Content$FolderBox$ctl03', value: OWN });
    expect(data.save).toEqual({ target: 'm$Content$SaveButtonsRow$svbtn', argument: '' });
  });
  it('reads an existing folder with delete, and a failed check', () => {
    const data = readFolderForm(parseDocument(folderEditPage('/lectio/123/', { id: SUB, invalid: true }), `${ROOT}DokumentFolderRediger.aspx?folderid=${SUB}`));
    expect(data).toMatchObject({ id: SUB, isNew: false, title: 'Rediger Mappe', name: { value: 'Romantikken' } });
    expect(data.remove).toEqual({ target: 'm$Content$EditFolderDeleteButton', argument: '' });
    expect(data.errors).toEqual(['Mappenavn skal udfyldes']);
  });
});

describe('documents model', () => {
  const docs = folder().documents;
  it('sorts by name, date and size', () => {
    expect(sortDocuments(docs, 'name', false).map((d) => d.id)).toEqual(['8001', '8003', '8002']);
    expect(sortDocuments(docs, 'date', true).map((d) => d.id)).toEqual(['8002', '8001', '8003']);
    expect(sortDocuments(docs, 'size', true).map((d) => d.id)).toEqual(['8002', '8001', '8003']);
  });
  it("keeps Lectio's newest-first order for lesson files, which have no year", () => {
    const lessons = folder({ folder: ACTIVITIES }).documents;
    expect(sortDocuments(lessons, 'date', true).map((d) => d.lesson)).toEqual(['ti 5/5 2. modul', 'to 22/1 2. modul', 'fr 16/5 3. modul']);
    expect(sortDocuments(lessons, 'date', false).map((d) => d.lesson)).toEqual(['fr 16/5 3. modul', 'to 22/1 2. modul', 'ti 5/5 2. modul']);
  });
  it('filters on name, comment and person', () => {
    expect(filterDocuments(docs, 'sommer').map((d) => d.id)).toEqual(['8001']);
    expect(filterDocuments(docs, 'anna').map((d) => d.id)).toEqual(['8002']);
    expect(filterDocuments(docs, '')).toHaveLength(3);
  });
  it('knows file kinds and sizes', () => {
    expect(['a.pdf', 'b.DOCX', 'c.pptx', 'd.xlsx', 'e.png', 'f.zip', 'g.java', 'Dansk stil.pptx...', 'h'].map(docKind)).toEqual(['pdf', 'word', 'slides', 'sheet', 'image', 'archive', 'code', 'slides', 'other']);
    expect(sizeBytes('598,9 KB')).toBeCloseTo(598.9 * 1024);
    expect(sizeBytes('16,0 MB')).toBe(16 * 1024 ** 2);
    expect(sizeBytes('3 B')).toBe(3);
  });
  it('finds folders in the tree and the path to them', () => {
    const tree = folder().tree;
    expect(pathTo(tree, SUB).map((n) => n.title)).toEqual(['Hold', '3a Da', 'Romantikken']);
    expect([...openFor(tree, SUB)]).toEqual(['S9__2', TEAM]);
    expect(findFolders(tree, 'da akt').map((f) => f.node.id)).toEqual([ACTIVITIES]);
  });
});

describe('appRoute for Dokumenter', () => {
  it('opens Lectio document links in the app', () => {
    expect(appRoute(`${ROOT}DokumentOversigt.aspx`)).toBe('/documents');
    expect(appRoute(`${ROOT}DokumentOversigt.aspx?folderid=H501__6`)).toBe('/documents?folder=H501__6');
    expect(appRoute(`${ROOT}dokumentrediger.aspx?dokumentid=8001&prevurl=x`)).toBe('/documents/8001');
    expect(appRoute(`${ROOT}dokumentrediger.aspx?folderid=S9__`)).toBe('/documents/new?folder=S9__');
    expect(appRoute(`${ROOT}DokumentFolderRediger.aspx?folderid=${SUB}`)).toBe(`/documents/folders/${SUB}`);
    expect(appRoute(`${ROOT}DokumentFolderRediger.aspx?parentfolderid=S9__`)).toBe('/documents/folders/new?parent=S9__');
    // Files themselves are not pages.
    expect(appRoute(`${ROOT}dokumenthent.aspx?documentid=8001`)).toBeNull();
  });
});
