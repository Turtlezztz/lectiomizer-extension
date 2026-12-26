// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { appRoute } from '@/lib/lectio/paths';
import { readTeamActivities } from '@/lib/lectio/readers/teams.js';
import { activitiesPage } from '../scripts/activities-fixture.mjs';
import { groupByWeek, hasContent, timeState, weekSpan, type TeamActivities } from '@/features/teams/activities';

const L = 'https://www.lectio.dk/lectio/123/';

const brick = (absid: string, when: string, room: string, tip: string) =>
  `<a href="/lectio/123/aktivitet/aktivitetforside2.aspx?absid=${absid}&amp;holdelementid=9" class="s2skemabrik s2normal s2brik" data-tooltip="${tip}">
    <div><div class="s2skemabrikcontent OnlyDesktop">${when} - <span data-lectiocontextcard="HE9">1a FY</span> • <span data-lectiocontextcard="T1">abc</span> • ${room}</div></div></a>`;

const row = (week: string, phase: string, link: string, note: string, homework: string) =>
  `<tr><td>${week}</td><td>${phase}</td><td class="ls-activity-col">${link}</td><td class="ls-titlenote-col">${note}</td><td class="ls-homework-col"><div class="ls-homework">${homework}</div></td></tr>`;

const page = `<html><body><form id="aspnetForm">
  <select name="s$m$Content$Content$actContentList$activityDisplayMode">
    <option selected="selected" value="Current">Vis kun aktuelle</option>
    <option value="CurrentSchoolYear">Vis nuværende skoleår</option>
    <option value="All">Vis alle skoleår</option>
  </select>
  <table id="s_m_Content_Content_actContentList_aaGV"><tbody>
    <tr><th>Uge</th><th>Forløb</th><th>Aktivitet</th><th>Titel/Note indhold</th><th>Lektier/Øvrigt indhold</th></tr>
    ${row('2026-51', '<a href="/lectio/123/studieplan/forloeb_vis.aspx?phaseid=5"><span>Termodynamik</span></a>',
      brick('100', 'ti 15/12 5. modul', '2.28', 'Idealgas\n15/12-2026 13:20 til 14:20\nHold: 1a FY'),
      '<strong>Idealgas</strong><br>Husk lommeregner<br>Medbring formelsamling',
      '<a href="/lectio/123/aktivitet/aktivitetforside2.aspx?id=7#hw1"><img src="x/doc-homework_ofo2.svg">Læs kap. 4.1-4.5</a>')}
    ${row('2026-51', '', brick('101', 'ti 15/12 6. modul', '2.28', '15/12-2026 14:30 til 15:30\nHold: 1a FY'), '',
      '<a href="/lectio/123//lc/1/res/2/Brinttank.docx"><img src="x/doc-not-homework_ofo2.svg">Brinttank.docx</a><a href="/lectio/123/aktivitet/aktivitetforside2.aspx?id=8"><img src="x/doc-not-homework_ofo2.svg">Forvandlingen (2017)<br>Del 1: side 6</a>')}
    ${row('2027-1', '', brick('102', 'ti 5/1 2. modul', '2.30', '5/1-2027 09:20 til 10:20\nHold: 1a FY'), '', '')}
  </tbody></table></form></body></html>`;

describe('readTeamActivities', () => {
  const data = readTeamActivities(parseDocument(page, `${L}aktivitet/AktivitetListe2.aspx?holdelementid=9`)) as TeamActivities;

  it('reads the display modes and the selected one', () => {
    expect(data.mode).toBe('Current');
    expect(data.modes.map((m) => m.value)).toEqual(['Current', 'CurrentSchoolYear', 'All']);
    expect(data.modeField).toBe('s$m$Content$Content$actContentList$activityDisplayMode');
  });

  it('reads each module with week, forløb, title and content', () => {
    expect(data.rows).toHaveLength(3);
    const [first, second, third] = data.rows;
    expect(first).toMatchObject({ week: { year: 2026, week: 51 }, absid: '100', date: 'ti 15/12', module: '5. modul', room: '2.28', title: 'Idealgas', start: '2026-12-15T13:20', end: '2026-12-15T14:20' });
    expect(first.items).toEqual([{ label: 'Læs kap. 4.1-4.5', href: `${L}aktivitet/aktivitetforside2.aspx?id=7#hw1`, homework: true }]);
    expect(second.items[0]).toMatchObject({ label: 'Brinttank.docx', homework: false });
    expect(second.items[1].label).toBe('Forvandlingen (2017)\nDel 1: side 6');
    expect(first.note).toBe('Husk lommeregner\nMedbring formelsamling');
    expect(second.title).toBe('');
    expect(hasContent(third)).toBe(false);
  });

  it('groups by week and knows which module is going on', () => {
    expect(groupByWeek(data.rows).map((w) => w.rows.length)).toEqual([2, 1]);
    const at = new Date(2026, 11, 15, 14, 54);
    expect(data.rows.map((r) => timeState(r, at))).toEqual(['past', 'now', 'future']);
  });
});

it('reads the demo page (scripts/gen-fixtures.mjs)', () => {
  const url = `${L}aktivitet/AktivitetListe2.aspx?holdelementid=800001`;
  const { modes, rows } = readTeamActivities(parseDocument(activitiesPage('/lectio/123/', { id: 800001, hold: '3a Ma' }), url)) as TeamActivities;
  expect(modes).toHaveLength(3);
  expect(rows.map((r) => [r.week?.week, r.absid, r.date, r.module, r.room, r.status, r.title])).toEqual([
    [49, '5001', 'ma 30/11', '2. modul', 'A12', 'normal', 'Introduktion'],
    [49, '5003', 'on 2/12', '4. modul', 'A12', 'cancelled', ''],
    [50, '5004', 'ti 8/12', '1. modul', 'A12', 'normal', 'Gruppearbejde'],
    [1, '5005', 'to 7/1', '3. modul', 'A12', 'normal', ''],
  ]);
  expect(rows[0]).toMatchObject({ note: 'Husk computer', start: '2026-11-30T09:20', items: [{ label: 'Læs side 12-18', homework: true }, { label: 'Arbejdsark.docx', homework: false }] });
});

describe('weekSpan', () => {
  it('spans Monday to Friday', () => {
    expect(weekSpan({ year: 2026, week: 51 })).toBe('14.–18. december');
    expect(weekSpan({ year: 2027, week: 5 })).toBe('1.–5. februar');
    expect(weekSpan({ year: 2026, week: 44 })).toBe('26.–30. oktober');
    expect(weekSpan({ year: 2027, week: 1 }, 2026)).toBe('4.–8. januar 2027');
    expect(weekSpan({ year: 2026, week: 51 }, 2026)).toBe('14.–18. december');
  });
});

it('routes Lectio\'s activity list to the team page', () => {
  expect(appRoute(`${L}aktivitet/AktivitetListe2.aspx?holdelementid=9`)).toBe('/teams/9?vis=aktiviteter');
});
