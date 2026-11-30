// Reads privat_aftale.aspx: the form for one of the student's own private
// appointments (new when there is no ?aftaleid=). Saving posts the same form
// back; Lectio then sends the browser on to prevurl, or shows the form again
// with its errors ("Datoerne har ikke den rigtige rækkefølge.").
import { text } from '../page-data.js';
import { ReaderError } from './util.js';

export const APPOINTMENT_FIELDS = {
  title: 'm$Content$titelTextBox$tb',
  startDate: 'm$Content$startdateCtrl$_date$tb',
  startTime: 'm$Content$startdateCtrl$startdateCtrl_time$tb',
  endDate: 'm$Content$enddateCtrl$_date$tb',
  endTime: 'm$Content$enddateCtrl$enddateCtrl_time$tb',
  comment: 'm$Content$commentTextBox$tb',
};
export const APPOINTMENT_SAVE = 'm$Content$savebuttonsCtrl$svbtn';
export const APPOINTMENT_DELETE = 'm$Content$savebuttonsCtrl$db';

const pad = n => String(n).padStart(2, '0');

// "01/12-2026" + "17:00" → "2026-12-01T17:00"
function stamp(date = '', time = '') {
  const d = date.match(/^(\d{1,2})\/(\d{1,2})-(\d{4})$/);
  const t = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!d) return '';
  return `${d[3]}-${pad(d[2])}-${pad(d[1])}T${t ? `${pad(t[1])}:${t[2]}` : '00:00'}`;
}

/** "2026-12-01T17:00" → { date: "01/12-2026", time: "17:00" } as Lectio's fields want them. */
export function lectioDateTime(value) {
  const m = (value || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) throw new Error('Ugyldig dato eller tid');
  return { date: `${m[3]}/${m[2]}-${m[1]}`, time: `${m[4]}:${m[5]}` };
}

export function isAppointmentPage(doc) {
  return !!doc.querySelector(`[name="${APPOINTMENT_FIELDS.title}"]`);
}

/** Lectio's own error texts on a form it sent back (validator stars and hidden validators left out). */
export function appointmentErrors(doc) {
  return Array.from(doc.querySelectorAll('#aspnetForm span.alert'))
    .filter(el => !el.classList.contains('validator') && !/display:\s*none/i.test(el.getAttribute('style') || ''))
    .map(el => text(el).replace(/^★\s*/, ''))
    .filter(Boolean);
}

export function readAppointment(doc) {
  if (!isAppointmentPage(doc)) throw new ReaderError('Den private aftale blev ikke fundet');
  const value = key => {
    const el = doc.querySelector(`[name="${APPOINTMENT_FIELDS[key]}"]`);
    return el ? (el.tagName === 'TEXTAREA' ? el.textContent : el.getAttribute('value')) || '' : '';
  };
  const id = new URL(doc.URL).searchParams.get('aftaleid') || null;
  return {
    id,
    title: value('title'),
    start: stamp(value('startDate'), value('startTime')),
    end: stamp(value('endDate'), value('endTime')),
    comment: value('comment').replace(/\r\n/g, '\n'),
    canDelete: !!doc.querySelector(`[onclick*="${APPOINTMENT_DELETE}"], [href*="${APPOINTMENT_DELETE}"]`),
  };
}
