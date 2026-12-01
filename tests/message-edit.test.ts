// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseEditStamp, takeEdits } from '@/lib/lectio/readers/thread.js';
import { readMessages } from '@/lib/lectio/readers/messages.js';

const content = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

const row = (n: string, inner: string) => `<div id="GridRowMessage">${inner.replaceAll('NN', n)}</div>`;
const menu = (edit: boolean) =>
  `<div class="message-menu"><div class="lec-context-menu"><ul>${
    edit ? `<li><a href="#" id="x_ctlNN_EditModeToggleBtn"><span class="ls-fonticon">edit</span>Rediger</a></li>` : ''
  }<li><a href="#" id="x_ctlNN_ReplyInNewThread"><span class="ls-fonticon">reply</span>Send ny besked til afsender</a></li></ul></div></div>`;
const message = (n: string, who: string, id: string, body: string, edit = false) =>
  row(
    n,
    `<div class="message-thread-message-sender"><span data-lectiocontextcard="${id}">${who}</span>, 01-12-2026 11:00:58</div>
     <div class="message-thread-message-header">Re: Emne</div>${menu(edit)}
     <div class="message-thread-message-content">${body}</div>`,
  );
const editForm = (n: string) =>
  row(
    n,
    `<div class="message-thread-message-header"><input type="text" id="x_ctlNN_EditModeHeaderTitleTB_tb" name="x$ctlNN$EditModeHeaderTitleTB$tb" value="Re: Emne"></div>
     <div class="message-thread-message-content"><textarea name="x$ctlNN$EditModeContentBBTB$TbxNAME$tb">Hej [b]alle[/b]</textarea></div>
     <a href="#" id="x_ctlNN_SaveEditMessageBtn">Gem</a><a href="#" id="x_ctlNN_DiscardEditMessageBtn">Annuller</a>`,
  );
const page = (rows: string) =>
  new DOMParser().parseFromString(
    `<html><head><meta name="msapplication-starturl" content="/lectio/681/forside.aspx?elevid=1"></head><body>
     <img id="s_m_picctrlthumbimage" onclick="x?usrid=1">
     <div id="s_m_Content_Content_ViewThreadPagePanel"><div class="thread-header-container"></div>
     <table id="s_m_MessagesGV"><tr><td>${rows}</td></tr></table></div></body></html>`,
    'text/html',
  );

describe('edited messages', () => {
  it('takes Lectio’s "Redigeret af" notes out of the text', () => {
    const el = content(
      'Hej med dig<br>\n<br>\nRedigeret af Alexander Rye. Underwood (L1h 05), d. 1/12-2026 08:40<br>\n<br>\nRedigeret af Alexander Rye. Underwood (L1h 05), d. 1/12-2026 08:42\n',
    );
    expect(takeEdits(el)).toEqual(['1/12-2026 08:40', '1/12-2026 08:42']);
    expect(el.innerHTML.trim()).toBe('Hej med dig');
  });

  it('leaves messages that only mention editing alone', () => {
    const el = content('Redigeret af mig selv i går<br>tak');
    expect(takeEdits(el)).toEqual([]);
    expect(el.innerHTML).toBe('Redigeret af mig selv i går<br>tak');
  });

  it('parses the edit stamp', () => {
    expect(parseEditStamp('1/12-2026 08:42')).toEqual(new Date(2026, 11, 1, 8, 42));
  });
});

describe('editing a message', () => {
  it('knows which messages Lectio lets you edit', () => {
    const doc = page(message('02', 'Mig (L3d 24)', 'U1', 'Første', true) + message('03', 'Rosa (L1ij 25)', 'U2', 'Svar'));
    const thread = (readMessages(doc) as any).thread;
    expect(thread.messages.map((m: any) => !!m.edit)).toEqual([true, false]);
    expect(thread.editing).toBeNull();
  });

  it('reads Lectio’s edit form in place of the message', () => {
    const doc = page(editForm('02') + message('03', 'Rosa (L1ij 25)', 'U2', 'Svar'));
    const thread = (readMessages(doc) as any).thread;
    expect(thread.messages).toHaveLength(1);
    expect(thread.editing.index).toBe(0);
    expect(thread.editing.body.value).toBe('Hej [b]alle[/b]');
    expect(thread.editing.title.value).toBe('Re: Emne');
    expect(thread.editing.save.id).toBe('x_ctl02_SaveEditMessageBtn');
  });

  it('reads a thread whose only message is being edited', () => {
    const thread = (readMessages(page(editForm('02'))) as any).thread;
    expect(thread.messages).toEqual([]);
    expect(thread.subject).toBe('Re: Emne');
  });
});
