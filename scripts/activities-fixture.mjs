// Synthetic aktivitet/AktivitetListe2.aspx ("Holdets aktiviteter") in Lectio's
// markup, with invented modules around the demo lesson (absid 5001).
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const activities = [
  { week: '2026-49', absid: 5001, day: 'ma 30/11', date: '30/11-2026', module: '2. modul', from: '09:20', to: '10:20', title: 'Introduktion', note: 'Husk computer', homework: ['Læs side 12-18'], files: ['Arbejdsark.docx'] },
  { week: '2026-49', absid: 5003, day: 'on 2/12', date: '2/12-2026', module: '4. modul', from: '11:50', to: '12:50', cancelled: true },
  { week: '2026-50', absid: 5004, day: 'ti 8/12', date: '8/12-2026', module: '1. modul', from: '08:15', to: '09:15', title: 'Gruppearbejde', files: ['En præsentation med et meget langt filnavn til at prøve linjeskift på en smal skærm.pptx'] },
  { week: '2027-1', absid: 5005, day: 'to 7/1', date: '7/1-2027', module: '3. modul', from: '10:30', to: '11:30' },
];

export function activitiesPage(base, { id, hold }) {
  const lesson = (a) => `${base}aktivitet/aktivitetforside2.aspx?absid=${a.absid}&amp;holdelementid=${id}`;
  const row = (a) => {
    const tip = [a.cancelled && 'Aflyst!', a.title, `${a.date} ${a.from} til ${a.to}`, `Hold: ${hold}`, 'Lærer: Lene Madsen (lm)', 'Lokale: A12'].filter(Boolean).join('\n');
    const content = `${a.day} ${a.module} - <span data-lectiocontextcard="HE${id}">${esc(hold)}</span> • <span data-lectiocontextcard="T200001">lm</span> • A12`;
    const homework = (a.homework || []).map((h, i) => `<a href="${lesson(a)}#hw${i + 1}"><img alt="" src="/lectio/img/doc-homework.svg">${esc(h)}</a><br>`).join('');
    const files = (a.files || []).map((f, i) => `<a href="${base}lc/${a.absid}/res/${i + 1}/${encodeURIComponent(f)}"><img alt="" src="/lectio/img/doc-not-homework.svg">${esc(f)}</a><br>`).join('');
    return `<tr><td>${a.week}</td><td></td><td class="ls-activity-col"><a href="${lesson(a)}" class="s2skemabrik ${a.cancelled ? 's2cancelled' : 's2normal'} s2brik lec-context-menu-instance" data-tooltip="${esc(tip)}"><div><div class="s2skemabrikcontent OnlyDesktop">${content}</div></div></a></td><td class="ls-titlenote-col">${a.title ? `<strong>${esc(a.title)}</strong><br>` : ''}${esc(a.note || '')}</td><td class="ls-homework-col"><div class="ls-homework">${homework}${files}</div></td></tr>`;
  };
  const modes = [['Current', 'Vis kun aktuelle'], ['CurrentSchoolYear', 'Vis nuværende skoleår'], ['All', 'Vis alle skoleår']];
  const select = `<select name="s$m$Content$Content$actContentList$activityDisplayMode" id="s_m_Content_Content_actContentList_activityDisplayMode">${modes.map(([v, l], i) => `<option${i ? '' : ' selected="selected"'} value="${v}">${l}</option>`).join('')}</select>`;
  const head = `<tr class="ls-first-header-row">${['Uge', 'Forløb', 'Aktivitet', 'Titel/Note indhold', 'Lektier/Øvrigt indhold'].map((h) => `<th>${h}</th>`).join('')}</tr>`;
  return `<!doctype html><html><head><title>Holdet ${esc(hold)} - Aktiviteter - Lectio</title></head><body><form id="aspnetForm" method="post" action="./AktivitetListe2.aspx?holdelementid=${id}"><a href="${base}logout.aspx">Log ud</a><div id="contenttable">${select}<table class="ls-table-layout2 textTop ls-activity-content-highlight lf-grid" id="s_m_Content_Content_actContentList_aaGV"><tbody>${head}${activities.map(row).join('')}</tbody></table></div></form></body></html>`;
}
