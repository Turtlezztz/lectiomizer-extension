import { describe, expect, it } from 'vitest';
import { isLectioUrl, isLoginPage, originalLectioUrl, takeoverRule } from '@/lib/takeover';

describe('takeoverRule', () => {
  const re = new RegExp(takeoverRule('681', []).condition.regexFilter, 'i');

  it.each([
    'https://www.lectio.dk/',
    'https://lectio.dk/',
    'https://www.lectio.dk/lectio/',
    'https://www.lectio.dk/lectio/681/',
    'https://www.lectio.dk/lectio/681/forside.aspx',
    'https://www.lectio.dk/lectio/681/Forside.aspx',
    'https://www.lectio.dk/lectio/681/default.aspx',
  ])('takes %s', (url) => expect(re.test(url)).toBe(true));

  it.each([
    originalLectioUrl('681'),
    'https://www.lectio.dk/lectio/681/forside.aspx?elevid=1',
    'https://www.lectio.dk/lectio/681/login.aspx',
    'https://www.lectio.dk/lectio/681/SkemaNy.aspx',
    'https://www.lectio.dk/lectio/6810/forside.aspx',
    'https://www.lectio.dk/lectio/123/forside.aspx',
    'http://www.lectio.dk/lectio/681/forside.aspx',
    'https://evil.dk/?https://www.lectio.dk/',
  ])('leaves %s', (url) => expect(re.test(url)).toBe(false));

  it('redirects to the app page', () => {
    expect(takeoverRule('681', []).action.redirect.extensionPath).toBe('/app.html');
  });
  it('excludes tabs only when there are some', () => {
    expect(takeoverRule('681', []).condition).not.toHaveProperty('excludedTabIds');
    expect(takeoverRule('681', [4, 7]).condition.excludedTabIds).toEqual([4, 7]);
  });
  it('rejects odd school ids', () => {
    expect(() => takeoverRule('6.*', [])).toThrow();
  });
});

it('isLoginPage', () => {
  expect(isLoginPage('https://www.lectio.dk/lectio/681/login.aspx?prevurl=forside.aspx')).toBe(true);
  expect(isLoginPage('https://www.lectio.dk/lectio/integration/unilogin.aspx?code=1')).toBe(true);
  expect(isLoginPage('https://www.lectio.dk/lectio/681/default.aspx')).toBe(true);
  expect(isLoginPage('https://www.lectio.dk/')).toBe(true);
  expect(isLoginPage('https://www.lectio.dk/lectio/681/forside.aspx')).toBe(false);
  expect(isLoginPage('https://www.lectio.dk/lectio/681/SkemaNy.aspx')).toBe(false);
});

it('isLectioUrl', () => {
  expect(isLectioUrl('https://www.lectio.dk/lectio/681/SkemaNy.aspx')).toBe(true);
  expect(isLectioUrl('chrome-extension://abc/app.html')).toBe(false);
  expect(isLectioUrl(undefined)).toBe(false);
});
