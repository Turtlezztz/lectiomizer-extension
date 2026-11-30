import { describe, expect, test } from 'vitest';
import { findEntry, parseRef } from '@/features/people/person';
import { parseEntry } from '@/features/people/directory';

const students = [
  parseEntry({ kind: 'elev', id: '1', label: 'Malte Fruergaard Pontoppidan (L3d 16)', href: '' }),
  parseEntry({ kind: 'elev', id: '2', label: 'Malte Frandsen (L2a 03)', href: '' }),
  parseEntry({ kind: 'elev', id: '3', label: 'Sebastian Bay Brandt Egaa (L1c 04)', href: '' }),
];

describe('message list senders', () => {
  test('the full name from the title finds the student', () => {
    const p = parseRef({ full: 'Malte Fruergaard Pontoppidan (L3d)' });
    expect(p.kind).toBe('elev');
    expect(findEntry(students, p)?.id).toBe('1');
  });

  test('a shortened name finds the one student in that class', () => {
    expect(findEntry(students, parseRef({ name: 'Malte Fru', full: 'Malte Fru (L3d)' }))?.id).toBe('1');
    expect(findEntry(students, parseRef({ name: 'Sebastian', full: 'Sebastian (L1c)' }))?.id).toBe('3');
  });

  test('a shortened name without a class is not guessed', () => {
    expect(findEntry(students, parseRef({ name: 'Malte', kind: 'elev' }))).toBeUndefined();
  });
});
