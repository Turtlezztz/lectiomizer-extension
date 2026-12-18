// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import AssignmentsPage from '@/features/assignments/AssignmentsPage';

vi.mock('@/lib/lectio/query', () => ({
  useSchoolId: () => '123',
  useAccount: () => ({ isPending: true }),
  useLectioAction: () => ({}),
  useLectioPage: () => ({ data: { data: { filters: [], assignments: [
    { title: 'A', hold: 'Mat', statusKind: 'waiting', href: 'https://www.lectio.dk/lectio/123/ElevAflevering.aspx?exerciseid=1' },
    { title: 'B', hold: 'Mat', statusKind: 'missing', href: null },
    { title: 'C', hold: 'Mat', statusKind: 'delivered', href: 'https://example.org/' },
  ] } } }),
}));

it('moves between focusable assignments across groups and leaves editing, modifiers and list edges alone', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const el = document.body.appendChild(document.createElement('div'));
  const root = createRoot(el);
  function press(key: string, modifiers: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
    document.activeElement!.dispatchEvent(event);
    return event.defaultPrevented;
  }
  try {
    await act(async () => root.render(h(MemoryRouter, null, h(AssignmentsPage))));
    const [first, last] = el.querySelectorAll<HTMLAnchorElement>('li a');
    const input = el.querySelector('input')!;
    input.focus();
    expect(press('ArrowDown')).toBe(false);
    expect(document.activeElement).toBe(input);
    first.focus();
    expect(press('ArrowUp')).toBe(false);
    expect(press('ArrowDown', { altKey: true })).toBe(false);
    expect(press('Tab')).toBe(false);
    expect(press('ArrowDown')).toBe(true);
    expect(document.activeElement).toBe(last);
    expect(press('ArrowDown')).toBe(false);
    expect(press('ArrowUp')).toBe(true);
    expect(document.activeElement).toBe(first);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});
