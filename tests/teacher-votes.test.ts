import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyVote, castVote, fetchTallies, fetchTally, parseTally, validIds } from '@/lib/votes';

describe('teacher votes client', () => {
  it('reads the answers the server gives, and nothing else', () => {
    expect(parseTally({ optedOut: true })).toEqual({ optedOut: true });
    expect(parseTally({ hidden: true, myVote: -1 })).toBeNull();
    expect(parseTally({ score: 4, myVote: 0 })).toEqual({ score: 4, myVote: 0 });
    expect(parseTally({ score: -3, myVote: -1 })).toEqual({ score: -3, myVote: -1 });
    expect(parseTally({ score: null, myVote: 1 })).toEqual({ score: null, myVote: 1 });
    expect(parseTally({ score: 4, myVote: 2 })).toBeNull();
    expect(parseTally({ score: 1.5, myVote: 0 })).toBeNull();
    expect(parseTally({ up: 7, down: 3, myVote: 0 })).toBeNull();
    expect(parseTally({ error: 'rate_limited' })).toBeNull();
    expect(parseTally(null)).toBeNull();
  });

  it('applies a vote at once: add, change and remove', () => {
    expect(applyVote({ score: 0, myVote: 0 }, 1)).toEqual({ score: 1, myVote: 1 });
    expect(applyVote({ score: 4, myVote: 1 }, -1)).toEqual({ score: 2, myVote: -1 });
    expect(applyVote({ score: -2, myVote: -1 }, 0)).toEqual({ score: -1, myVote: 0 });
    expect(applyVote({ score: null, myVote: 0 }, 1)).toEqual({ score: null, myVote: 1 });
    expect(applyVote({ optedOut: true }, 1)).toEqual({ optedOut: true });
  });

  it('only sends digit ids', () => {
    expect(validIds({ schoolId: '681', teacherId: '123', studentId: '456' })).toBe(true);
    expect(validIds({ schoolId: '681', teacherId: '123', studentId: '' })).toBe(false);
    expect(validIds({ schoolId: '681', teacherId: 'abc', studentId: '456' })).toBe(false);
  });

  describe('rooms', () => {
    afterEach(() => vi.unstubAllGlobals());
    const bodies = () => {
      const sent: unknown[] = [];
      vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ score: null, myVote: 0, tallies: {} }));
      });
      return sent;
    };

    it('sends a room as roomId and a teacher as teacherId', async () => {
      const sent = bodies();
      await fetchTally({ schoolId: '681', teacherId: '8', studentId: '5', kind: 'room' });
      await castVote({ schoolId: '681', teacherId: '8', studentId: '5', kind: 'room' }, 1);
      await fetchTally({ schoolId: '681', teacherId: '9', studentId: '5' });
      await fetchTallies({ schoolId: '681', studentId: '5', kind: 'room' }, ['8', '9']);
      await fetchTallies({ schoolId: '681', studentId: '5' }, ['1']);
      expect(sent).toEqual([
        { schoolId: '681', roomId: '8', studentId: '5' },
        { schoolId: '681', roomId: '8', studentId: '5', value: 1 },
        { schoolId: '681', teacherId: '9', studentId: '5' },
        { schoolId: '681', studentId: '5', roomIds: ['8', '9'] },
        { schoolId: '681', studentId: '5', teacherIds: ['1'] },
      ]);
    });
  });
});
