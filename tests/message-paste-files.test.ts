import { describe, expect, it } from 'vitest';
import { formatSize, pastedName, transferFiles } from '@/features/messages/files';

const transfer = (files: File[], text = '') =>
  ({
    getData: (type: string) => (type === 'text/plain' ? text : ''),
    items: files.map((f) => ({ kind: 'file', getAsFile: () => f })),
    files,
  }) as unknown as DataTransfer;

const now = new Date(2026, 11, 17, 14, 30, 5);
const png = (name = 'image.png') => new File(['x'], name, { type: 'image/png' });

describe('pasted and dropped message files', () => {
  it('names a pasted picture after the time, so two pastes differ', () => {
    expect(transferFiles(transfer([png()]), true, now).map((f) => f.name)).toEqual(['billede-20261217-143005.png']);
    expect(transferFiles(transfer([png(), png()]), true, now).map((f) => f.name)).toEqual([
      'billede-20261217-143005-1.png',
      'billede-20261217-143005-2.png',
    ]);
  });

  it('keeps real file names and the type', () => {
    const [f] = transferFiles(transfer([png('skema.png')]), true, now);
    expect(f.name).toBe('skema.png');
    expect(pastedName(png(), now).type).toBe('image/png');
  });

  it('leaves a paste with text to the text field', () => {
    expect(transferFiles(transfer([png()], 'Hej med dig'), true, now)).toEqual([]);
  });

  it('keeps dropped files as they are', () => {
    expect(transferFiles(transfer([png(), new File(['x'], 'noter.pdf')]), false, now).map((f) => f.name)).toEqual(['image.png', 'noter.pdf']);
  });

  it('writes sizes like Lectio', () => {
    expect(formatSize(900)).toBe('900 B');
    expect(formatSize(1536)).toBe('1,5 KB');
    expect(formatSize(3 * 1024 ** 2)).toBe('3 MB');
    expect(formatSize(250 * 1024)).toBe('250 KB');
  });
});
