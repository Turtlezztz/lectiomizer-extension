import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { safeEqual, teacherKey, voterKey } from '../src/keys.ts';
import { PEPPER } from './helpers.ts';

const hmac = (msg: string) => createHmac('sha256', PEPPER).update(msg).digest('hex');

describe('keys', () => {
  it('teacherKey is HMAC-SHA256(PEPPER, "teacher:school:laererid")', async () => {
    expect(await teacherKey(PEPPER, '681', '12345')).toBe(hmac('teacher:681:12345'));
    expect(await teacherKey(PEPPER, '681', '12345')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('voterKey is HMAC-SHA256(PEPPER, "voter:school:elevid:teacherKey")', async () => {
    const t = await teacherKey(PEPPER, '681', '12345');
    expect(await voterKey(PEPPER, '681', '999', t)).toBe(hmac(`voter:681:999:${t}`));
  });

  it('is stable, and differs per school, teacher and pepper', async () => {
    expect(await teacherKey(PEPPER, '681', '1')).toBe(await teacherKey(PEPPER, '681', '1'));
    expect(await teacherKey(PEPPER, '681', '1')).not.toBe(await teacherKey(PEPPER, '682', '1'));
    expect(await teacherKey(PEPPER, '681', '1')).not.toBe(await teacherKey(PEPPER, '681', '2'));
    expect(await teacherKey(PEPPER, '681', '1')).not.toBe(await teacherKey(PEPPER + 'x', '681', '1'));
  });

  it("gives the same student a different voterKey per teacher, so their votes can't be linked", async () => {
    const a = await voterKey(PEPPER, '681', '999', await teacherKey(PEPPER, '681', '1'));
    const b = await voterKey(PEPPER, '681', '999', await teacherKey(PEPPER, '681', '2'));
    expect(a).not.toBe(b);
  });

  it('safeEqual', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', 'abc')).toBe(false);
  });
});
