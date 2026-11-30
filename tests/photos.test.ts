// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { classMembersPath, readClassIds } from '@/features/people/photos';
import { fullPhoto } from '@/lib/lectio/lectio.js';

const L = 'https://www.lectio.dk/lectio/123/';

describe('school photos', () => {
  it('reads class ids from FindSkema.aspx?type=stamklasse', () => {
    const doc = parseDocument(
      `<html><body><div id="m_Content_listecontainer">
        <a href="/lectio/123/SkemaNy.aspx?type=stamklasse&amp;klasseid=81784420482">L1a1</a>
        <a href="/lectio/123/SkemaNy.aspx?type=stamklasse&amp;klasseid=75121561698">L2a1</a>
        <a href="/lectio/123/SkemaNy.aspx?type=stamklasse&amp;klasseid=75121561698">L2a1</a>
        <a href="/lectio/123/subnav/members.aspx?klasseid=1">Not a schedule</a>
      </div></body></html>`,
      `${L}FindSkema.aspx?type=stamklasse`,
    );
    expect(readClassIds(doc)).toEqual(['81784420482', '75121561698']);
  });
  it('asks for the class list with pictures, students and teachers', () => {
    expect(classMembersPath('42')).toBe('subnav/members.aspx?klasseid=42&showstudents=1&showteachers=1&reporttype=withpics');
  });
  it('enlarges to the full-size picture', () => {
    expect(fullPhoto(`${L}GetImage.aspx?pictureid=9&maxwidth=50`)).toBe(`${L}GetImage.aspx?pictureid=9&fullsize=1`);
  });
});
