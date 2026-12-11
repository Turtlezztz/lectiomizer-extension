import { describe, expect, it } from 'vitest';
import { createPageLocks } from '@/lib/lectio/page-lock';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A task that runs until `finish()` is called, noting when it started and ended. */
function task(log: string[], name: string) {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  return {
    finish,
    run: async () => {
      log.push(`${name}+`);
      await done;
      log.push(`${name}-`);
      return name;
    },
  };
}

describe('the session gate\'s lock in the phone app', () => {
  it('lets shared holders run side by side', async () => {
    const locks = createPageLocks();
    const log: string[] = [];
    const a = task(log, 'a');
    const b = task(log, 'b');
    const pa = locks.request('s', { mode: 'shared' }, a.run);
    const pb = locks.request('s', { mode: 'shared' }, b.run);
    await tick();
    expect(log).toEqual(['a+', 'b+']);
    a.finish();
    b.finish();
    expect(await Promise.all([pa, pb])).toEqual(['a', 'b']);
  });

  it('runs an exclusive holder alone', async () => {
    const locks = createPageLocks();
    const log: string[] = [];
    const alone = task(log, 'alone');
    const next = task(log, 'next');
    const other = task(log, 'other');
    const p1 = locks.request('s', { mode: 'exclusive' }, alone.run);
    const p2 = locks.request('s', { mode: 'shared' }, next.run);
    const p3 = locks.request('s', { mode: 'exclusive' }, other.run);
    await tick();
    expect(log).toEqual(['alone+']);
    alone.finish();
    await tick();
    expect(log).toEqual(['alone+', 'alone-', 'next+']);
    next.finish();
    await tick();
    expect(log).toEqual(['alone+', 'alone-', 'next+', 'next-', 'other+']);
    other.finish();
    await Promise.all([p1, p2, p3]);
  });

  it('makes a shared request wait behind a waiting exclusive one', async () => {
    const locks = createPageLocks();
    const log: string[] = [];
    const first = task(log, 'first');
    const alone = task(log, 'alone');
    const late = task(log, 'late');
    const all = [locks.request('s', { mode: 'shared' }, first.run), locks.request('s', { mode: 'exclusive' }, alone.run), locks.request('s', { mode: 'shared' }, late.run)];
    await tick();
    expect(log).toEqual(['first+']);
    first.finish();
    await tick();
    expect(log).toEqual(['first+', 'first-', 'alone+']);
    alone.finish();
    late.finish();
    await Promise.all(all);
    expect(log).toEqual(['first+', 'first-', 'alone+', 'alone-', 'late+', 'late-']);
  });

  it('releases the lock when the holder fails', async () => {
    const locks = createPageLocks();
    await expect(locks.request('s', { mode: 'exclusive' }, () => Promise.reject(new Error('nej')))).rejects.toThrow('nej');
    expect(await locks.request('s', { mode: 'exclusive' }, async () => 'ok')).toBe('ok');
  });

  it('keeps locks with different names apart', async () => {
    const locks = createPageLocks();
    const log: string[] = [];
    const a = task(log, 'a');
    const pa = locks.request('one', { mode: 'exclusive' }, a.run);
    expect(await locks.request('two', { mode: 'exclusive' }, async () => 'free')).toBe('free');
    a.finish();
    await pa;
  });
});
