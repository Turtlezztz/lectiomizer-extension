// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { readHoldId, readHoldTabs, readMessageFolder, readMaterials, readModuleAccount, readPhaseList } from '@/lib/lectio/readers/teams.js';
import { holdDocumentsRoute, holdMessagesRoute, phaseListState, type ModuleAccount, type PhaseListItem } from '@/features/teams/hold-pages';

const L = 'https://www.lectio.dk/lectio/123/';
const doc = (body: string, path = 'x.aspx') => parseDocument(`<html><body><div id="contenttable">${body}</div></body></html>`, L + path);

describe('readHoldId', () => {
  it('reads the hold id from Lectio\'s hold tabs', () => {
    const d = doc(`<div id="s_m_HeaderContent_subnavigator_generic_tr" class="ls-subnav1">
      <div class="buttonlink"><a href="/lectio/123/SkemaNy.aspx?type=holdelement&amp;holdelementid=408">Skema</a></div>
      <div class="buttonlink"><a href="/lectio/123/DokumentOversigt.aspx?holdid=390&amp;holdelementid=408">Dokumenter</a></div>
      <div class="buttonlink"><a href="/lectio/123/beskeder2.aspx?mappeid=390">Beskeder</a></div></div>`);
    expect(readHoldId(d)).toBe('390');
    expect(readHoldId(doc('<p>intet</p>'))).toBeNull();
  });
  it('reads the message folder from the Beskeder tab, apart from the hold id', () => {
    const d = doc(`<div id="s_m_HeaderContent_subnavigator_generic_tr"><a href="/lectio/123/beskeder2.aspx?mappeid=777">Beskeder</a></div>`);
    expect(readMessageFolder(d)).toBe('777');
    expect(readHoldId(d)).toBeNull();
  });
  it('tells Dokumenter and Bøger apart: a hold can have one without the other', () => {
    const tabs = (links: string) => readHoldTabs(doc(`<div id="s_m_HeaderContent_subnavigator_generic_tr">${links}</div>`));
    expect(tabs('<a href="/lectio/123/DokumentOversigt.aspx?holdid=390">Dokumenter</a>')).toEqual({ hasDocuments: true, hasBooks: false });
    expect(tabs('<a href="/lectio/123/BD/HoldReservations.aspx?HoldID=390">Bøger</a>')).toEqual({ hasDocuments: false, hasBooks: true });
  });
  it('builds the in-app routes from it', () => {
    expect(holdDocumentsRoute('390')).toBe('/documents?folder=H390__');
    expect(holdMessagesRoute('390')).toBe('/messages?mappe=390');
  });
});

describe('readPhaseList', () => {
  const d = doc(`<span id="s_m_Content_Content_titlelbl">Holdets forløb</span><table id="s_m_Content_Content_forloebGV"><tbody>
    <tr><th>Forløb</th><th>Periode</th><th>Estimat</th><th>Moduler</th></tr>
    <tr><td><a href="/lectio/123/studieplan/forloeb_vis.aspx?phaseid=11&amp;prevurl=x">Intro</a></td><td><div> 01-11-2024 - 24-11-2024 </div></td><td> 10,00</td><td>12</td></tr>
    <tr><td><a href="/lectio/123/studieplan/forloeb_vis.aspx?phaseid=12">Rumgeometri</a></td><td><div> 07-09-2026 - 20-12-2026 </div></td><td> </td><td>26</td></tr>
  </tbody></table>`);
  const phases = readPhaseList(d) as PhaseListItem[];
  it('reads each forløb', () => {
    expect(phases).toEqual([
      { id: '11', title: 'Intro', href: `${L}studieplan/forloeb_vis.aspx?phaseid=11&prevurl=x`, periods: [{ start: '2024-11-01', end: '2024-11-24' }], estimate: 10, modules: 12 },
      { id: '12', title: 'Rumgeometri', href: `${L}studieplan/forloeb_vis.aspx?phaseid=12`, periods: [{ start: '2026-09-07', end: '2026-12-20' }], estimate: null, modules: 26 },
    ]);
  });
  it('knows which forløb is running (the end day included)', () => {
    expect(phases.map((p) => phaseListState(p, new Date(2026, 11, 20, 15)))).toEqual(['past', 'now']);
    expect(phaseListState(phases[1], new Date(2026, 11, 21, 0, 1))).toBe('past');
  });
  // Assumed markup: no saved page has a forløb with two periods, so this uses one <div> per period like the single ones.
  it('reads every period of a forløb, and it is over only after the last one', () => {
    const cell = (periods: string) =>
      readPhaseList(doc(`<table id="s_m_Content_Content_forloebGV"><tbody><tr><td><a href="/lectio/123/studieplan/forloeb_vis.aspx?phaseid=13">Todelt</a></td><td>${periods}</td><td></td><td>8</td></tr></tbody></table>`))[0] as PhaseListItem;
    const both = [{ start: '2026-08-10', end: '2026-09-25' }, { start: '2026-11-23', end: '2026-12-18' }];
    const phase = cell('<div>10-08-2026 - 25-09-2026</div><div>23-11-2026 - 18-12-2026</div>');
    expect(phase.periods).toEqual(both);
    expect(cell('10-08-2026 - 25-09-2026<br>23-11-2026 - 18-12-2026').periods).toEqual(both);
    expect(cell('10-08-2026 - ').periods).toEqual([{ start: '2026-08-10', end: null }]);
    expect(cell('').periods).toEqual([]);
    const on = (m: number, d: number) => phaseListState(phase, new Date(2026, m - 1, d, 12));
    expect([on(8, 1), on(9, 1), on(10, 20), on(12, 1), on(12, 19)]).toEqual(['future', 'now', 'future', 'now', 'past']);
  });
  describe('around the clock changes (Danish time)', () => {
    const tz = process.env.TZ;
    beforeAll(() => { process.env.TZ = 'Europe/Copenhagen'; });
    afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });
    const phase = (end: string): PhaseListItem => ({ id: '1', title: 'X', href: '', periods: [{ start: '2027-01-04', end }], estimate: null, modules: null });
    it('ends at midnight after a 23-hour day (summer time starts)', () => {
      const p = phase('2027-03-28');
      expect(phaseListState(p, new Date(2027, 2, 28, 23, 59))).toBe('now');
      expect(phaseListState(p, new Date(2027, 2, 29, 0, 30))).toBe('past');
    });
    it('still runs late on a 25-hour day (winter time starts)', () => {
      const p = phase('2027-10-31');
      expect(phaseListState(p, new Date(2027, 9, 31, 23, 30))).toBe('now');
      expect(phaseListState(p, new Date(2027, 10, 1, 0, 0))).toBe('past');
    });
  });
});

describe('readMaterials', () => {
  it('reads title, type and bogdepot', () => {
    const d = doc(`<div id="s_m_Content_Content_LectioDetailIslandMateriallist_pa"><table id="s_m_Content_Content_MaterialsStudents"><tbody>
      <tr><th><a>Titel</a></th><th><a>Type</a></th><th><a>Bogdepot</a></th><th><a>Bemærkning</a></th></tr>
      <tr><td>MAT B1 htx</td><td>Bog</td><td>Ja</td><td class="wrap"></td></tr>
      <tr><td>Noter</td><td>Kompendium</td><td>Nej</td><td class="wrap">Printes selv</td></tr></tbody></table></div>`);
    expect(readMaterials(d)).toEqual([
      { title: 'MAT B1 htx', type: 'Bog', bookDepot: true, comment: '' },
      { title: 'Noter', type: 'Kompendium', bookDepot: false, comment: 'Printes selv' },
    ]);
  });
});

describe('readModuleAccount', () => {
  it('reads the hold row, its teachers and the notes', () => {
    const d = doc(`<div id="s_m_Content_Content_LectioDetailIslandModulregnskab_pa"><table id="s_m_Content_Content_afholdtelektionertbl"><tbody>
      <tr><th rowspan="2">Holdelement</th><th colspan="2">Undervisning</th><th colspan="2">Anden aktivitet</th><th rowspan="2">Total</th><th rowspan="2">Holdnorm</th><th rowspan="2">Afvigelse</th></tr>
      <tr><th>Afholdt</th><th>Planlagt</th><th>Afholdt</th><th>Planlagt</th></tr>
      <tr><td>L3d MA</td><td>39</td><td>15</td><td>0</td><td>16</td><td>70</td><td>113</td><td>-38,1%</td></tr>
      <tr><td><div class="IndentedBlock"><i>Uden lærerkreditering</i></div></td><td>0</td><td>0</td><td>0</td><td>0</td><td>0</td><td></td><td></td></tr>
      <tr><td><div class="IndentedBlock">Lærer A (abc)</div></td><td>39</td><td>15</td><td>0</td><td>16</td><td>70</td><td>113</td><td></td></tr>
    </tbody></table><div class="ls-card-filled"><ul><li>Note et.</li></ul></div></div>`);
    const a = readModuleAccount(d) as ModuleAccount;
    expect(a.hold).toEqual({ name: 'L3d MA', taught: { held: 39, planned: 15 }, other: { held: 0, planned: 16 }, total: 70, norm: 113, deviation: -38.1 });
    expect(a.teachers.map((t) => t.name)).toEqual(['Lærer A (abc)']);
    expect(a.notes).toEqual(['Note et.']);
  });
  it('reads Danish thousands separators', () => {
    const d = doc(`<table id="s_m_Content_Content_afholdtelektionertbl"><tbody>
      <tr><td>Hold</td><td>1.234,5</td><td>12</td><td>0</td><td>0</td><td>1.234,5</td><td>2.000</td><td>-38,3%</td></tr>
    </tbody></table>`);
    const a = readModuleAccount(d) as ModuleAccount;
    expect(a.hold).toMatchObject({ taught: { held: 1234.5, planned: 12 }, total: 1234.5, norm: 2000, deviation: -38.3 });
  });
});
