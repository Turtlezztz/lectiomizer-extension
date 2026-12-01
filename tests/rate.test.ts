import { describe, expect, it } from 'vitest';
import { DAY, shouldAsk } from '@/features/rate/model';

describe('rate prompt', () => {
  const installed = 1_000_000;

  it('asks two days after install', () => {
    expect(shouldAsk(installed, null, installed + DAY)).toBe(false);
    expect(shouldAsk(installed, null, installed + 2 * DAY)).toBe(true);
  });

  it('waits out a snooze and never asks after an answer', () => {
    const until = installed + 20 * DAY;
    expect(shouldAsk(installed, until, until - 1)).toBe(false);
    expect(shouldAsk(installed, until, until)).toBe(true);
    expect(shouldAsk(installed, 'done', installed + 100 * DAY)).toBe(false);
  });

  it('does not ask without an install time', () => {
    expect(shouldAsk(null, null, installed)).toBe(false);
  });
});
