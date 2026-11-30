// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { appRoute, appointmentPath } from '@/lib/lectio/paths';
import { readSchedule } from '@/lib/lectio/readers/schedule.js';
import { readHome } from '@/lib/lectio/readers/home.js';
import { appointmentErrors, isAppointmentPage, lectioDateTime, readAppointment } from '@/lib/lectio/readers/appointment.js';
import { appointmentId, modulesOnly, toLessons } from '@/features/schedule/lessons';
import { gapsOfDay } from '@/features/schedule/free-time';

const L = 'https://www.lectio.dk/lectio/681/';
const doc = (body: string, url = `${L}SkemaNy.aspx`) => parseDocument(`<html><body>${body}</body></html>`, url);

// As SkemaNy.aspx renders a private appointment (captured 30/11-2026).
const privateBrick = `<a href="/lectio/681/privat_aftale.aspx?aftaleid=84288896320&amp;prevurl=SkemaNy.aspx" class="s2skemabrik s2bgbox s2normal s2brik lec-context-menu-instance" data-tooltip="Lectiomizer testaftale
1/12-2026 17:00 til 18:00

Note:
Test af private aftaler.
Linje to.">
<div class="s2skemabrikInnerContainer"><span class="s2skemabrikIcons"><span class="ls-fonticon ls-note">sms</span><span class="ls-fonticon ls-privataftale">lock</span></span><div class="s2timeline">17:00-18:00</div><div class="s2skemabrikcontent">
<span style="word-wrap:break-word;">Lectiomizer testaftale</span></div></div></a>`;
const lessonBrick = `<a href="/lectio/681/aktivitet/aktivitetforside2.aspx?absid=1&amp;prevurl=SkemaNy.aspx" class="s2skemabrik s2bgbox s2normal s2brik" data-tooltip="1/12-2026 13:30 til 15:00
Hold: 3a Ma"><div class="s2skemabrikcontent OnlyDesktop"><span data-lectiocontextcard="HE1">3a Ma</span></div></a>`;

const form = (fields: Record<string, string>, extra = '') => `<form id="aspnetForm" method="post" action="./privat_aftale.aspx?aftaleid=84288896320&amp;prevurl=SkemaNy.aspx">
<input type="hidden" name="__VIEWSTATEX" value="abc">
<input name="m$Content$titelTextBox$tb" type="text" value="${fields.title ?? ''}">
<input name="m$Content$startdateCtrl$_date$tb" type="text" value="${fields.sd ?? ''}">
<span id="m_Content_startdateCtrl__date_av" class="alert validator"><span class="alert validator">★</span><span class="alert" style="display:none;"></span><span style="display:none;">Teksten må maksimalt være 10 tegn lang</span></span>
<input name="m$Content$startdateCtrl$startdateCtrl_time$tb" type="text" value="${fields.st ?? ''}">${extra}
<input name="m$Content$enddateCtrl$_date$tb" type="text" value="${fields.ed ?? ''}">
<input name="m$Content$enddateCtrl$enddateCtrl_time$tb" type="text" value="${fields.et ?? ''}">
<textarea name="m$Content$commentTextBox$tb">${fields.comment ?? ''}</textarea>
${fields.id ? `<a id="m_Content_savebuttonsCtrl_db" onclick="if (!window.confirm('Er du sikker?')) { return false; } __doPostBack('m$Content$savebuttonsCtrl$db','Delete'); return false;">Slet</a>` : ''}
<a id="m_Content_savebuttonsCtrl_svbtn" onclick="WebForm_DoPostBackWithOptions(new WebForm_PostBackOptions(&quot;m$Content$savebuttonsCtrl$svbtn&quot;, &quot;&quot;, true, &quot;&quot;, &quot;&quot;, false, true)); return false;">Gem</a>
</form>`;

describe('private appointments', () => {
  it('are read from the schedule and marked private', () => {
    const raw = readSchedule(doc(`<table class="s2skema"><tr><td>${privateBrick}${lessonBrick}</td></tr></table>`));
    const own = raw.find((l: any) => l.private);
    expect(own).toMatchObject({ id: 'aftaleid:84288896320', title: 'Lectiomizer testaftale', start: '2026-12-01T17:00', end: '2026-12-01T18:00', private: true });
    expect(raw.find((l: any) => !l.private)).not.toHaveProperty('private');
    const lessons = toLessons(raw);
    const appointment = lessons.find((l) => l.private)!;
    expect(appointment.name).toBe('Lectiomizer testaftale');
    expect(appointment.noteText).toBe('Test af private aftaler.\nLinje to.');
    expect(appointmentId(appointment)).toBe('84288896320');
    // An appointment after school is no mellemtime.
    expect(gapsOfDay(lessons)).toHaveLength(1);
    expect(gapsOfDay(modulesOnly(lessons))).toHaveLength(0);
  });

  it('are marked on the forside', () => {
    const home = readHome(doc(`<div id="contenttable"><div id="s_m_Content_Content_skemaIsland_pa"><div class="dashboardTextHeader">I morgen</div>${privateBrick.replace('SkemaNy', 'forside')}</div></div>`, `${L}forside.aspx`));
    expect(home.days[0].lessons[0]).toMatchObject({ private: true, title: 'Lectiomizer testaftale' });
  });

  it('open in the app', () => {
    expect(appRoute(`${L}privat_aftale.aspx?aftaleid=84288896320&prevurl=SkemaNy.aspx`)).toBe('/schedule?aftale=84288896320');
    expect(appRoute(`${L}privat_aftale.aspx?prevurl=SkemaNy.aspx`)).toBe('/schedule?aftale=ny');
    expect(appointmentPath('7')).toBe('privat_aftale.aspx?aftaleid=7&prevurl=SkemaNy.aspx');
    expect(appointmentPath(null)).toBe('privat_aftale.aspx?prevurl=SkemaNy.aspx');
  });

  it('reads the form of an existing appointment', () => {
    const d = doc(form({ id: '1', title: 'Tandlæge', sd: '01/12-2026', st: '17:00', ed: '01/12-2026', et: '18:00', comment: 'Husk\r\nkort' }), `${L}privat_aftale.aspx?aftaleid=84288896320&prevurl=SkemaNy.aspx`);
    expect(isAppointmentPage(d)).toBe(true);
    expect(readAppointment(d)).toEqual({ id: '84288896320', title: 'Tandlæge', start: '2026-12-01T17:00', end: '2026-12-01T18:00', comment: 'Husk\nkort', canDelete: true });
    expect(appointmentErrors(d)).toEqual([]);
  });

  it('reads an empty form for a new appointment', () => {
    const d = doc(form({}), `${L}privat_aftale.aspx?prevurl=SkemaNy.aspx`);
    expect(readAppointment(d)).toEqual({ id: null, title: '', start: '', end: '', comment: '', canDelete: false });
  });

  it("finds Lectio's errors when it sends the form back", () => {
    const d = doc(form({ title: 'x' }, '<span class="alert">Datoerne har ikke den rigtige rækkefølge.</span>'), `${L}privat_aftale.aspx?prevurl=SkemaNy.aspx`);
    expect(appointmentErrors(d)).toEqual(['Datoerne har ikke den rigtige rækkefølge.']);
    expect(isAppointmentPage(doc('<table class="s2skema"></table>'))).toBe(false);
  });

  it('writes dates the way Lectio wants them', () => {
    expect(lectioDateTime('2026-12-01T07:05')).toEqual({ date: '01/12-2026', time: '07:05' });
    expect(() => lectioDateTime('')).toThrow();
  });
});
