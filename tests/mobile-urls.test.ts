import { describe, expect, it } from 'vitest';
import { callbackFinishPattern, cookieDomainsFor, endedSignedIn, isLectioAddress, linkKind, loginFinishPattern, schoolOf } from '@/mobile/urls';
import { SUMMARY, notificationId, toShow } from '@/mobile/notice-list';
import type { Notice } from '@/lib/sync/store';

// The shells match case-insensitively against the full address.
const matches = (pattern: string, url: string) => new RegExp(pattern, 'i').test(url);

describe('loginFinishPattern', () => {
  const pattern = loginFinishPattern('681');

  it('ends the login when the student\'s forside is asked for', () => {
    expect(matches(pattern, 'https://www.lectio.dk/lectio/681/forside.aspx')).toBe(true);
    expect(matches(pattern, 'https://www.lectio.dk/lectio/681/Forside.aspx?elevid=123')).toBe(true);
    expect(matches(pattern, 'https://lectio.dk/lectio/681/forside.aspx')).toBe(true);
  });

  it('never ends it on a login page, also one that mentions the forside', () => {
    for (const url of [
      'https://www.lectio.dk/lectio/681/login.aspx',
      'https://www.lectio.dk/lectio/681/login.aspx?prevurl=forside.aspx',
      'https://www.lectio.dk/lectio/681/login.aspx?prevurl=https%3A%2F%2Fwww.lectio.dk%2Flectio%2F681%2Fforside.aspx',
      'https://www.lectio.dk/lectio/681/default.aspx',
      'https://www.lectio.dk/lectio/681/integration/unilogin/login.aspx',
      'https://www.lectio.dk/lectio/login_list.aspx',
      'https://www.lectio.dk/lectio/681/forside.aspxx',
      'https://www.lectio.dk/lectio/681/sub/forside.aspx',
    ]) {
      expect(matches(pattern, url), url).toBe(false);
    }
  });

  it('never ends it on UniLogin, MitID or a site that carries Lectio\'s address', () => {
    for (const url of [
      'https://broker.unilogin.dk/auth/realms/broker/protocol/saml?RelayState=https://www.lectio.dk/lectio/681/forside.aspx',
      'https://nemlog-in.mitid.dk/login.aspx/mitid?returnUrl=https%3A%2F%2Fwww.lectio.dk%2Flectio%2F681%2Fforside.aspx',
      'https://evil.example/https://www.lectio.dk/lectio/681/forside.aspx',
      'https://www.lectio.dk.evil.example/lectio/681/forside.aspx',
      'http://www.lectio.dk/lectio/681/forside.aspx',
    ]) {
      expect(matches(pattern, url), url).toBe(false);
    }
  });

  it('is for the student\'s own school, or any when it is unknown', () => {
    expect(matches(pattern, 'https://www.lectio.dk/lectio/68/forside.aspx')).toBe(false);
    expect(matches(pattern, 'https://www.lectio.dk/lectio/6810/forside.aspx')).toBe(false);
    expect(matches(loginFinishPattern(null), 'https://www.lectio.dk/lectio/42/forside.aspx')).toBe(true);
    expect(matches(loginFinishPattern('6.1'), 'https://www.lectio.dk/lectio/6x1/forside.aspx')).toBe(false);
  });
});

describe('endedSignedIn', () => {
  it('expects a session when the browser was closed on one of the school\'s pages', () => {
    expect(endedSignedIn('https://www.lectio.dk/lectio/681/SkemaNy.aspx', '681')).toBe(true);
    expect(endedSignedIn('https://www.lectio.dk/lectio/681/aktivitet/aktivitetforside2.aspx?absid=1', '681')).toBe(true);
  });

  it('does not when it was closed on a login page, another school or another site', () => {
    for (const url of ['', 'https://www.lectio.dk/lectio/681/login.aspx', 'https://www.lectio.dk/lectio/681/default.aspx', 'https://www.lectio.dk/lectio/681/logout.aspx', 'https://www.lectio.dk/lectio/12/SkemaNy.aspx', 'https://broker.unilogin.dk/auth', 'https://www.lectio.dk/']) {
      expect(endedSignedIn(url, '681'), url).toBe(false);
    }
  });
});

describe('schoolOf', () => {
  it('reads the school from a Lectio address', () => {
    expect(schoolOf('https://www.lectio.dk/lectio/681/login.aspx')).toBe('681');
    expect(schoolOf('https://www.lectio.dk/lectio/login_list.aspx')).toBeNull();
    expect(schoolOf('https://example.com/lectio/681/login.aspx')).toBeNull();
  });
});

describe('callbackFinishPattern', () => {
  const pattern = callbackFinishPattern('http://127.0.0.1:51234/auth/callback');

  it('stops at the callback OpenAI sends the browser to', () => {
    expect(matches(pattern, 'http://127.0.0.1:51234/auth/callback?code=abc&state=xyz')).toBe(true);
    expect(matches(pattern, 'http://127.0.0.1:51234/auth/callback')).toBe(true);
  });

  it('does not stop anywhere else', () => {
    for (const url of [
      'https://auth.openai.com/api/accounts/authorize?redirect_uri=http%3A%2F%2F127.0.0.1%3A51234%2Fauth%2Fcallback',
      'https://auth.openai.com/?next=http://127.0.0.1:51234/auth/callback?code=x',
      'http://127.0.0.1:51235/auth/callback?code=abc',
      'http://127x0.0.1:51234/auth/callback?code=abc',
      'http://127.0.0.1:51234/auth/callback2?code=abc',
    ]) {
      expect(matches(pattern, url), url).toBe(false);
    }
  });
});

describe('cookieDomainsFor', () => {
  it('shares the Lectio session with Lectio only', () => {
    expect(cookieDomainsFor('https://www.lectio.dk/lectio/681/forside.aspx')).toEqual(['lectio.dk']);
    expect(isLectioAddress('https://lectio.dk/')).toBe(true);
    expect(cookieDomainsFor('https://notlectio.dk/')).toEqual([]);
    expect(cookieDomainsFor('https://www.lectio.dk.example.com/')).toEqual([]);
    expect(isLectioAddress('https://ibog.dk/')).toBe(false);
  });

  it('shares the ibog.dk login with ibog.dk and the publishers', () => {
    const domains = cookieDomainsFor('https://ibog.dk/?id=499&action=login');
    expect(domains).toContain('ibog.dk');
    expect(domains).toContain('systime.dk');
    expect(cookieDomainsFor('https://matb.systime.dk/')).toEqual(domains);
    expect(domains).not.toContain('lectio.dk');
  });

  it('gives any other site no cookies', () => {
    expect(cookieDomainsFor('https://www.studienet.dk/s?q=x')).toEqual([]);
    expect(cookieDomainsFor('https://auth.openai.com/')).toEqual([]);
    expect(cookieDomainsFor('mailto:a@b.dk')).toEqual([]);
    expect(cookieDomainsFor('ikke en adresse')).toEqual([]);
  });
});

describe('linkKind', () => {
  it('leaves the app\'s own pages to the router, on Android and on iOS', () => {
    expect(linkKind('#/schedule', 'https://localhost/index.html#/')).toBe('app');
    expect(linkKind('https://localhost/index.html#/lesson/1', 'https://localhost/index.html')).toBe('app');
    expect(linkKind('#/schedule', 'capacitor://localhost/index.html')).toBe('app');
    expect(linkKind('capacitor://localhost/assets/x.png', 'capacitor://localhost/index.html')).toBe('app');
  });

  it('opens web pages in the in-app browser', () => {
    expect(linkKind('https://www.lectio.dk/lectio/681/forside.aspx?lectiomizer=fra', 'capacitor://localhost/')).toBe('browser');
    expect(linkKind('http://example.com/', 'https://localhost/')).toBe('browser');
    expect(linkKind('//www.studienet.dk/x', 'https://localhost/')).toBe('browser');
  });

  it('hands mail, phone and calendar links to the phone', () => {
    for (const href of ['mailto:laerer@skole.dk', 'tel:+4512345678', 'sms:12345678', 'webcal://lectiomizer.turtlezz.dk/v1/feed/x.ics']) expect(linkKind(href, 'https://localhost/'), href).toBe('system');
  });

  it('leaves addresses that only mean something inside the page', () => {
    for (const href of ['blob:https://localhost/1', 'data:text/plain,hej', 'javascript:void(0)', 'http://[bad']) expect(linkKind(href, 'https://localhost/'), href).toBe('leave');
  });
});

describe('what the phone shows for new notices', () => {
  const notice = (id: string, title: string): Notice => ({ id, kind: 'message', createdAt: 0, read: false, item: { id, title, href: `https://www.lectio.dk/lectio/681/beskeder2.aspx?id=${id}`, description: 'Lene Madsen' } });

  it('shows up to three notices one by one', () => {
    const shown = toShow([notice('a', 'Ekskursion'), notice('b', 'Husk bøger')]);
    expect(shown.map((s) => s.notice)).toEqual(['a', 'b']);
    expect(shown[0].title).toBeTruthy();
    expect(shown[0].body).toBeTruthy();
    expect(new Set(shown.map((s) => s.id)).size).toBe(2);
  });

  it('gathers more than three in one summary', () => {
    const shown = toShow(['a', 'b', 'c', 'd'].map((id) => notice(id, `Besked ${id}`)));
    expect(shown).toHaveLength(1);
    expect(shown[0].notice).toBe(SUMMARY);
    expect(shown[0].title).toBe('4 nye ting i Lectio');
    expect(shown[0].body.split('\n')).toHaveLength(3);
  });

  it('gives a notice the same id every time, one that fits a Java int', () => {
    for (const id of ['a', 'absid:102|changed|2026-11-16T10:00', 'x'.repeat(500), SUMMARY, '']) {
      const n = notificationId(id);
      expect(n).toBe(notificationId(id));
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThan(2 ** 31);
    }
    expect(notificationId('a')).not.toBe(notificationId('b'));
  });
});
