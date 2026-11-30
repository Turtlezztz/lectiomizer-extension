// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { groupKind, readGroups, readGroupSourceUrl, readHolds } from '@/lib/lectio/readers/groups.js';
import { isGroupPage, readTeamTitle } from '@/lib/lectio/readers/teams.js';
import { groupGroups, holdRouteFor, searchGroups, type Group } from '@/features/groups/groups';

const L = 'https://www.lectio.dk/lectio/123/';

describe('readGroupSourceUrl', () => {
  it('builds the search data URL from Avanceret skema', () => {
    const doc = parseDocument(
      `<html><body><input id="m_Content_addParticipantDD_inp" data-dropdowninit="Autocomplete.autocompleteCtrl(&quot;m_Content_addParticipantDD_inp&quot;, ['AvanceretSkema_14426536063_2026'],{targetValue:&quot;x&quot;})"></body></html>`,
      `${L}FindSkemaAdv.aspx`,
    );
    expect(readGroupSourceUrl(doc)).toBe(`${L}cache/DropDown.aspx?type=AvanceretSkema&afdeling=14426536063&subcache=2026`);
  });
  it('is null without the search box', () => {
    expect(readGroupSourceUrl(parseDocument('<html><body></body></html>', `${L}FindSkemaAdv.aspx`))).toBeNull();
  });
});

describe('readGroups', () => {
  const json = JSON.stringify({
    key: 'AvanceretSkema_1_2026',
    items: [
      ['Aicha Echammari (ae)', 'T17879342357', '', '11', ' ft', null, true],
      ['L1a1 MA', 'HE1', '', '11', ' fhe', null, true],
      ['L Minecraft-klubben', 'GE67694755427', '', '11', 'groupuser fhe', null, true],
      ['Alle L3d-elever', 'GE67581500966', '', '11', 'groupbuiltin fhe', null, true],
      ['Alle L3d-lærere', 'GE67581501037', '', '11', 'groupbuiltin fhe', null, true],
      ['Alle 3. HTX-elever (Lyn)', 'GE67581483334', '', '11', 'groupbuiltin fhe', null, true],
      ['Alle Dansk-lærere (Lyn)', 'GE64987485935', '', '11', 'groupbuiltin fhe', null, true],
      ['Alle B3a-elever', 'GE9', '', '21', 'groupbuiltin fhe', null, true],
      ['L Minecraft-klubben', 'GE67694755427', '', '11', 'groupuser fhe', null, true],
    ],
  });
  it('keeps only groups in the own afdeling, once each, with their kind', () => {
    expect(readGroups(json)).toEqual([
      { id: '67694755427', name: 'L Minecraft-klubben', kind: 'other' },
      { id: '67581500966', name: 'Alle L3d-elever', kind: 'class' },
      { id: '67581501037', name: 'Alle L3d-lærere', kind: 'teachers' },
      { id: '67581483334', name: 'Alle 3. HTX-elever (Lyn)', kind: 'year' },
      { id: '64987485935', name: 'Alle Dansk-lærere (Lyn)', kind: 'teachers' },
    ]);
  });
  it('falls back to every group when none are marked as the own afdeling', () => {
    expect(readGroups({ items: [['Skakklub', 'GE5', '', '21', 'groupuser', null, true]] })).toEqual([{ id: '5', name: 'Skakklub', kind: 'other' }]);
  });
  it('sorts kinds of builtin groups', () => {
    expect(groupKind('Alle GF Elever (Lyn)', true)).toBe('year');
    expect(groupKind('Alle LGF1-elever', true)).toBe('class');
    expect(groupKind('Alle Lærere (Lyn)', true)).toBe('teachers');
    expect(groupKind('Alle elever HCØ FRB', false)).toBe('other');
  });
});

describe('group pages', () => {
  it('reads the name and kind from a group page title', () => {
    const doc = parseDocument(
      `<html><head><title>Gruppen L Festudvalget - elever - Lærere og elever - Lectio - TEC</title></head><body></body></html>`,
      `${L}subnav/members.aspx?holdelementid=1`,
    );
    expect(readTeamTitle(doc)).toBe('L Festudvalget - elever');
    expect(isGroupPage(doc)).toBe(true);
    const hold = parseDocument(`<html><body><div id="s_m_HeaderContent_MainTitle">Holdet L1a1 MA - Skema</div></body></html>`, `${L}SkemaNy.aspx`);
    expect(readTeamTitle(hold)).toBe('L1a1 MA');
    expect(isGroupPage(hold)).toBe(false);
  });
});

describe('searchGroups / groupGroups', () => {
  const g = (id: string, name: string, kind: Group['kind']): Group => ({ id, name, kind, search: name.toLowerCase() });
  const all = [g('1', 'Alle L1a10-elever', 'class'), g('2', 'Alle L1a2-elever', 'class'), g('3', 'L Skakklubben', 'other')];
  it('matches every word', () => {
    expect(searchGroups(all, 'skak').map((x) => x.id)).toEqual(['3']);
    expect(searchGroups(all, 'alle l1a2').map((x) => x.id)).toEqual(['2']);
  });
  it('groups by kind with clubs first and names in natural order', () => {
    expect(groupGroups(all).map((s) => [s.kind, s.groups.map((x) => x.id)])).toEqual([
      ['other', ['3']],
      ['class', ['2', '1']],
    ]);
  });
});

describe('readHolds and holdRouteFor', () => {
  const json = {
    items: [
      ['L1a1 MA', 'HE1', '', '11', ' fhe', null, true],
      ['B1a1 MA', 'HE2', '', '21', ' fhe', null, true],
      ['Alle L3d-elever', 'GE10', '', '11', 'groupbuiltin fhe', null, true],
      ['Alle 3. HTX-elever (Lyn)', 'GE11', '', '11', 'groupbuiltin fhe', null, true],
    ],
  };
  it('reads holds', () => {
    expect(readHolds(json)).toEqual([{ id: '1', name: 'L1a1 MA' }, { id: '2', name: 'B1a1 MA' }]);
  });
  const index = {
    groups: new Map([['alle l3d-elever', '10'], ['alle 3. htx-elever (lyn)', '11']]),
    holds: new Map([['l1a1 ma', '1']]),
  };
  it('links message recipients by name', () => {
    expect(holdRouteFor(index, 'Gruppe', 'Alle 3. HTX-elever (Lyn)')).toBe('/groups/11');
    expect(holdRouteFor(index, 'Hold', 'L1a1 MA')).toBe('/teams/1');
    expect(holdRouteFor(index, 'Klasse', 'L3d')).toBe('/groups/10');
    expect(holdRouteFor(index, 'Gruppe', 'Ukendt')).toBeNull();
  });
});
