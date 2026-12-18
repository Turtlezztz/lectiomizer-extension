// @vitest-environment jsdom
// The hold readers against real Lectio markup: tests/lectio-pages holds the parts each reader reads,
// cut from saved Lectio pages, trimmed to a few rows and anonymized (made-up teachers, holds and ids).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { readMaterials, readModuleAccount, readPhaseList, readTeamActivities } from '@/lib/lectio/readers/teams.js';
import { readDescriptions } from '@/lib/lectio/readers/descriptions.js';
import type { ModuleAccount, PhaseListItem } from '@/features/teams/hold-pages';
import type { TeamActivities } from '@/features/teams/activities';

const L = 'https://www.lectio.dk/lectio/123/';
const page = (name: string, path: string) =>
  parseDocument(`<html><body><div id="contenttable">${readFileSync(`tests/lectio-pages/${name}.html`, 'utf8')}</div></body></html>`, L + path);

describe('hold pages from Lectio', () => {
  it('reads Aktiviteter (AktivitetListe2.aspx)', () => {
    const a = readTeamActivities(page('aktiviteter', 'aktivitet/AktivitetListe2.aspx?holdelementid=100002')) as TeamActivities;
    expect(a.modes.map((m) => m.label)).toEqual(['Vis kun aktuelle', 'Vis nuværende skoleår', 'Vis alle skoleår']);
    expect(a.rows).toHaveLength(3);
    expect(a.rows[0]).toMatchObject({
      week: { year: 2026, week: 51 },
      phase: { label: 'Termodynamik' },
      date: 'ti 15/12',
      module: '5. modul',
      room: '2.28',
      teachers: ['anl'],
      start: '2026-12-15T13:20',
      end: '2026-12-15T14:20',
      title: 'Termodynamik - idealgasligning',
    });
    expect(a.rows[0].items).toEqual([expect.objectContaining({ label: 'Vi begynder på Termodynamiske processer kap. 4.1-4.5', homework: true })]);
    expect(a.rows[1].items).toEqual([expect.objectContaining({ label: 'Brinttank.docx', homework: false })]);
  });

  it('reads the forløbsliste', () => {
    const phases = readPhaseList(page('forloeb', 'studieplan/forloebsliste.aspx?holdelementid=100002')) as PhaseListItem[];
    expect(phases.map((p) => [p.title, p.start, p.end, p.estimate, p.modules])).toEqual([
      ['Intro til MatA - Tal og bogstav regning', '2024-11-01', '2024-11-24', 10, 12],
      ['Ligninger og uligheder', '2024-11-25', '2025-01-12', null, 21],
      ['Geometri - Trigonometri og cirklen', '2025-01-06', '2025-02-09', null, 22],
    ]);
  });

  it('reads Materialer', () => {
    expect(readMaterials(page('materialer', 'MaterialOverview.aspx?holdelementid=100002'))).toEqual([
      { title: 'Jensen og Marthinus: MAT B1 htx (papirbog) 3. udg. 2017, SYSTIME (papir)', type: 'Bog', bookDepot: true, comment: '' },
    ]);
  });

  it('reads Modulregnskab', () => {
    const a = readModuleAccount(page('modulregnskab', 'subnav/modulregnskab.aspx?holdelementid=100002')) as ModuleAccount;
    expect(a.hold).toEqual({ name: '3a MA', taught: { held: 39, planned: 15 }, other: { held: 0, planned: 16 }, total: 70, norm: 113, deviation: -38.1 });
    expect(a.teachers.map((t) => t.name)).toEqual(['Bo Lærer (bol)']);
    expect(a.notes).toHaveLength(2);
  });

  it('reads the hold\'s undervisningsbeskrivelse (hold_undervisningsbeskrivelse.aspx) with the shared reader', () => {
    const { descriptions } = readDescriptions(page('uvb', 'studieplan/hold_undervisningsbeskrivelse.aspx?holdelementid=100002'));
    expect(descriptions).toHaveLength(1);
    const d = descriptions[0];
    expect(d).toMatchObject({ kind: 'Undervisningsbeskrivelse', subject: 'Matematik A', institution: 'TEC', teachers: 'Bo Lærer, Anne Lærer' });
    expect(d.holds.map((h: { label: string }) => h.label)).toEqual(['1a MA', '2a MA', '3a MA']);
    expect(d.phases).toHaveLength(1);
    expect(d.phases[0]).toMatchObject({ number: '1', title: 'Intro til MatA - Tal og bogstav regning' });
    expect(d.phases[0].fields.map((f) => f?.label)).toContain('Indhold');
  });
});
