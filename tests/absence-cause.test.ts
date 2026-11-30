// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseDocument } from '@/lib/lectio/client';
import { readAbsenceCauseForm } from '@/lib/lectio/readers/absence.js';

const URL_ = 'https://www.lectio.dk/lectio/123/fravaer_aarsag.aspx?elevid=1&id=2&prevurl=subnav%2ffravaerelev_fravaersaarsager.aspx';

// Trimmed from Lectio's "Angiv fraværsårsag" page.
const page = ({ reason = '', note = '', error = false } = {}) => `<html><body>
<form method="get" action="ContentSearch.aspx" id="search"></form>
<form method="post" action="./fravaer_aarsag.aspx?elevid=1&amp;id=2" id="aspnetForm">
<input type="hidden" name="__VIEWSTATEX" value="abc">
<table class="ls-table-layout1 ls-std-table-inputlist"><tr><th>Fraværsårsag:</th><td>
<span id="s_m_Content_Content_StudentReasonDD" class="nowrap ls-control-dropdown"><select name="s$m$Content$Content$StudentReasonDD$dd" id="s_m_Content_Content_StudentReasonDD_dd">
<option ${reason ? '' : 'selected="selected"'} value=""></option>
<option value="Andet">Andet</option>
<option value="Kom for sent">Kom for sent</option>
<option ${reason === 'Sygdom' ? 'selected="selected"' : ''} value="Sygdom">Sygdom</option>
</select></span></td></tr>
<tr><th>Kommentar:</th><td><span class="nowrap"><textarea name="s$m$Content$Content$cancelStudentNote$tb" maxlength="1000" id="s_m_Content_Content_cancelStudentNote_tb">
${note}</textarea><span id="s_m_Content_Content_cancelStudentNote_av" class="alert validator"><span id="s_m_Content_Content_cancelStudentNote_lv" class="alert" style="${error ? '' : 'display:none;'}">Teksten må maksimalt være 1000 tegn lang</span></span></span></td></tr>
</table>
<a href="#" data-role="button" onclick="WebForm_DoPostBackWithOptions(new WebForm_PostBackOptions(&quot;s$m$Content$Content$savecancelapplyBtn$svbtn&quot;, &quot;&quot;, true, &quot;&quot;, &quot;&quot;, false, true)); return false;" id="s_m_Content_Content_savecancelapplyBtn_svbtn">Gem</a>
<a href="/lectio/123/subnav/fravaerelev_fravaersaarsager.aspx" id="s_m_Content_Content_savecancelapplyBtn_cbtn">Annuller</a>
</form></body></html>`;

describe('readAbsenceCauseForm', () => {
  it('reads the causes, fields and save target of an empty form', () => {
    const form: any = readAbsenceCauseForm(parseDocument(page(), URL_));
    expect(form.reasons).toEqual(['Andet', 'Kom for sent', 'Sygdom']);
    expect(form.reason).toBe('');
    expect(form.note).toBe('');
    expect(form.noteMax).toBe(1000);
    expect(form.reasonField).toBe('s$m$Content$Content$StudentReasonDD$dd');
    expect(form.noteField).toBe('s$m$Content$Content$cancelStudentNote$tb');
    expect(form.save).toEqual({ target: 's$m$Content$Content$savecancelapplyBtn$svbtn', argument: '' });
    expect(form.errors).toEqual([]);
  });

  it('reads an existing cause and comment', () => {
    const form: any = readAbsenceCauseForm(parseDocument(page({ reason: 'Sygdom', note: 'Feber' }), URL_));
    expect(form.reason).toBe('Sygdom');
    expect(form.note).toBe('Feber');
  });

  it("reads Lectio's visible validation message", () => {
    const form: any = readAbsenceCauseForm(parseDocument(page({ error: true }), URL_));
    expect(form.errors).toEqual(['Teksten må maksimalt være 1000 tegn lang']);
  });
});
