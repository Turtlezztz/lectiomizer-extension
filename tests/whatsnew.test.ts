import { describe, expect, it } from 'vitest';
import { changesOf, compareVersions, notesBetween } from '@/features/whatsnew/model';

const body = (items: string[]) => `## Nyt\n\n${items.map((i) => `- ${i}`).join('\n')}\n\n## Commits\n\n- Refactor things\n\n## Install\n\n### Firefox\n\n1. Download it.\n- not a change\n`;

describe('whats new', () => {
  it('compares versions numerically', () => {
    expect(compareVersions('2.2.10', '2.2.9')).toBe(1);
    expect(compareVersions('v2.2.9', '2.2.9')).toBe(0);
    expect(compareVersions('2.2', '2.2.1')).toBe(-1);
  });

  it('reads only the bullets under "Nyt"', () => {
    expect(changesOf(body(['Ret dine beskeder', 'Hurtigere skema']))).toEqual(['Ret dine beskeder', 'Hurtigere skema']);
    expect(changesOf("## What's new\n\n- Old English commit\n\n## Install")).toEqual([]);
  });

  it('keeps the versions after the old one up to the installed one, newest first', () => {
    const releases = [
      { tag_name: 'v2.2.11', body: body(['future']) },
      { tag_name: 'v2.2.10', body: body(['ten']), published_at: '2026-12-01T12:00:00Z' },
      { tag_name: 'v2.2.9', body: body(['nine']) },
      { tag_name: 'v2.2.8', body: '## Install' },
      { tag_name: 'v2.2.7', body: body(['seven']) },
      { tag_name: 'v2.2.6', body: body(['draft']), draft: true },
    ];
    const notes = notesBetween(releases, '2.2.7', '2.2.10');
    expect(notes.map((n) => n.version)).toEqual(['2.2.10', '2.2.9']);
    expect(notes[0]).toEqual({ version: '2.2.10', date: '2026-12-01T12:00:00Z', changes: ['ten'] });
    expect(notesBetween(releases, '2.2.10', '2.2.10')).toEqual([]);
  });
});
