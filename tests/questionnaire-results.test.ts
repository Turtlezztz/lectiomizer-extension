// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { appRoute } from '@/lib/lectio/paths';
import { readQuestionnaireResults, splitChoices } from '@/lib/lectio/readers/questionnaire.js';
import {
  NO_FILTER, describeFilter, groupsOf, matchingKeys, openState, respondentsOf, responseRate, tally, textAnswers, toggleChoice,
  type QuestionnaireResults,
} from '@/features/questionnaires/results';
import { exportName, toCsvResponses, toCsvSummary, toHtml, toJson, toMarkdown } from '@/features/questionnaires/results-export';
import { questionnaireResultsPage } from '../scripts/questionnaire-fixture.mjs';

const URL_ = 'https://www.lectio.dk/lectio/123/spoergeskema/spoergeskemarapportering.aspx?id=3901&prevurl=spoergeskema%2fspoergeskema_rapport.aspx';
const load = (opts: { anonymous?: boolean } = {}) =>
  readQuestionnaireResults(parseDocument(questionnaireResultsPage('/lectio/123/', opts), URL_)) as QuestionnaireResults;

describe('readQuestionnaireResults', () => {
  it('reads the info, counts and links', () => {
    const r = load();
    expect(r).toMatchObject({ id: '3901', title: 'Motion i hverdagen', owner: 'Ida Kjær (1c 03)', anonymous: true });
    expect(openState(r.answering)).toEqual({ open: true, period: '28/10 11:19 – 29/1 11:19' });
    expect(r.stats?.total).toMatchObject({ enrolled: 16, submitted: 4, notAnswered: 12 });
    expect(r.stats?.groups.map((g) => g.label)).toEqual(['Antal lærere', 'Antal elever']);
    expect(responseRate(r)).toEqual({ submitted: 4, enrolled: 16, percent: 25 });
    expect(r.links.excelAll).toMatch(/type=AlleSvar/);
    expect(r.links.questionnaire).toMatch(/mode=display/);
  });

  it('reads the counts next to the Excel button when not anonymous', () => {
    const r = load({ anonymous: false });
    expect(r.anonymous).toBe(false);
    expect(r.stats?.total?.notAnswered).toBe(12);
  });

  it('reads sections, choice and text questions', () => {
    const r = load();
    expect(r.questions.map((q) => `${q.number}:${q.kind}:${q.level}:${q.multiple}`)).toEqual(['1:info:1:false', '1.1:choice:2:false', '1.2:choice:2:true', '1.3:text:2:false']);
    const [section, single, multi, text] = r.questions;
    expect(section.text?.textContent?.trim()).toBe('Om din vej til skole');
    expect(single.text?.querySelector('b')?.textContent).toBe('regn');
    expect(single.options).toEqual([{ label: 'Ja', count: 2, percent: 50 }, { label: 'Nej', count: 1, percent: 25 }]);
    expect(single.unanswered).toEqual({ count: 1, percent: 25 });
    expect(multi.responses[0].choices).toEqual(['Cykel', 'Bus, tog og metro']);
    expect(text.responses[2].answer).toBe('Mere salt\nog sand');
    expect(textAnswers(text, null)).toHaveLength(3);
  });

  it('names respondents when Lectio does', () => {
    const r = load({ anonymous: false });
    expect(r.questions[1].responses[0].respondent).toEqual({ key: 'U1', name: 'Lene Madsen (lm)', code: 'lm', group: 'lærer', anonymous: false, role: 'teacher' });
    expect(groupsOf(respondentsOf(r))).toEqual([{ group: 'Lærere', count: 1 }, { group: '2025 b', count: 2 }, { group: '2025 c', count: 1 }]);
  });
});

describe('splitChoices', () => {
  it('keeps labels with commas whole', () => {
    expect(splitChoices('Bus, tog og metro, Cykel', ['Cykel', 'Bus, tog og metro'])).toEqual(['Bus, tog og metro', 'Cykel']);
    expect(splitChoices('', ['A'])).toEqual([]);
    expect(splitChoices('Ukendt', ['A'])).toEqual(['Ukendt']);
  });
});

describe('filtering', () => {
  it('counts again for the respondents who chose an option', () => {
    const r = load();
    const [, single, multi, text] = r.questions;
    expect(matchingKeys(r, NO_FILTER)).toBeNull();
    expect(tally(single, null).options).toEqual(single.options);
    const filter = toggleChoice(NO_FILTER, single.key, 'Ja');
    const keys = matchingKeys(r, filter)!;
    expect([...keys]).toEqual(['Respondent #1', 'Respondent #2']);
    const t = tally(multi, keys);
    expect(t.total).toBe(2);
    expect(t.options.map((o) => [o.label, o.count, o.percent])).toEqual([['Cykel', 1, 50], ['Bus, tog og metro', 2, 100], ['Bil', 0, 0]]);
    expect(textAnswers(text, keys).map((a) => a.answer)).toEqual(['Glatte veje.']);
    expect(describeFilter(r, filter)).toBe('1.1: “Ja”');
    // Two options of one question widen; a second question narrows.
    expect(matchingKeys(r, toggleChoice(filter, single.key, 'Nej'))!.size).toBe(3);
    expect([...matchingKeys(r, toggleChoice(filter, multi.key, 'Cykel'))!]).toEqual(['Respondent #1']);
    expect(toggleChoice(filter, single.key, 'Ja')).toEqual(NO_FILTER);
  });

  it('filters by group', () => {
    const r = load({ anonymous: false });
    expect([...matchingKeys(r, { choices: [], group: 'Lærere' })!]).toEqual(['U1']);
  });
});

describe('exports', () => {
  const r = load();
  it('names the file after the title', () => {
    expect(exportName({ title: 'A/B: "test"' })).toBe('A B test – resultater');
  });
  it('writes CSV for Danish Excel', () => {
    const csv = toCsvResponses(r, { filter: NO_FILTER });
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Respondent;1.1 Har du haft problemer?;1.2 Hvilke transportmidler?;1.3 Hvad er det største problem?');
    expect(lines[1]).toBe('Respondent #1;Ja;Cykel, Bus, tog og metro;Glatte veje.');
    expect(csv).toContain('"Mere salt\nog sand"');
    const summary = toCsvSummary(r, { filter: toggleChoice(NO_FILTER, r.questions[1].key, 'Ja') });
    expect(summary).toContain('1.2;Hvilke transportmidler?;Bus, tog og metro;2;100');
    expect(summary).toContain('1.3;Hvad er det største problem?;Skriftlige svar;1;');
  });
  it('adds name columns when respondents are named', () => {
    const csv = toCsvResponses(load({ anonymous: false }), { filter: NO_FILTER });
    expect(csv).toContain('Lene Madsen (lm);lm;Lærer;Ja');
  });
  it('writes a standalone HTML report that escapes answers', () => {
    const html = toHtml(r, { filter: NO_FILTER, includeResponses: true, madeAt: new Date(2026, 10, 30, 12) });
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<h1>Motion i hverdagen</h1>');
    expect(html).toContain('25 %');
    expect(html).toContain('Alle besvarelser');
    expect(html).not.toContain('<b>regn</b>');
  });
  it('writes Markdown and JSON', () => {
    const mdText = toMarkdown(r, { filter: NO_FILTER });
    expect(mdText).toContain('| Ja | 2 | 50 % |');
    expect(mdText).toContain('- Mere salt og sand');
    const json = JSON.parse(toJson(r, { filter: NO_FILTER }));
    expect(json.respondents).toBe(4);
    expect(json.questions[2]).toMatchObject({ number: '1.2', multiple: true });
    expect(json.questions[2].answers[0].answer).toEqual(['Cykel', 'Bus, tog og metro']);
  });
});

describe('appRoute', () => {
  it('opens results in the app', () => {
    expect(appRoute(URL_)).toBe('/questionnaires/3901/results');
  });
});
