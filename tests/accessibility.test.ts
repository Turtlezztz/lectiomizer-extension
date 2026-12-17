// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Segmented } from '@/components/ui/segmented';
import { Calendar } from '@/components/ui/date-picker';
import { ErrorState } from '@/components/ui/states';
import { SkeletonRows } from '@/components/ui/skeleton';
import { CommandPalette } from '@/app/CommandPalette';
import { useRouteA11y } from '@/app/useRouteA11y';
import { keyboardShortcutsOn } from '@/lib/settings';
import { sanitize } from '@/components/RichText';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: { root: Root; el: HTMLElement } | null = null;
function mount(node: React.ReactElement) {
  const el = document.body.appendChild(document.createElement('div'));
  const root = createRoot(el);
  act(() => root.render(node));
  mounted = { root, el };
  return el;
}

afterEach(() => {
  if (mounted) {
    act(() => mounted!.root.unmount());
    mounted.el.remove();
    mounted = null;
  }
  document.title = '';
});

describe('Segmented', () => {
  it('exposes radiogroup semantics, roving tabindex, prevents default on arrows, and moves focus', () => {
    function Demo() {
      const [val, setVal] = useState('a');
      return h(Segmented, {
        value: val,
        onChange: setVal,
        'aria-label': 'Filter',
        options: [
          { value: 'a', label: 'Alle' },
          { value: 'b', label: 'Åbne' },
          { value: 'c', label: 'Lukket', ariaLabel: 'Lukkede opgaver' },
        ],
      });
    }
    const el = mount(h(Demo));
    const group = el.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-label')).toBe('Filter');

    const radios = Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(radios[2].getAttribute('aria-label')).toBe('Lukkede opgaver');

    let arrowEv!: KeyboardEvent;
    act(() => {
      radios[0].focus();
      arrowEv = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      radios[0].dispatchEvent(arrowEv);
    });
    expect(arrowEv.defaultPrevented).toBe(true);
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(radios[1].tabIndex).toBe(0);
    expect(document.activeElement).toBe(radios[1]);

    act(() => {
      radios[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    });
    expect(radios[2].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radios[2]);

    act(() => {
      radios[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    });
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radios[0]);
  });
});

describe('Calendar min-date focus clamping', () => {
  it('keeps actual focus and tabIndex on min date when pressing ArrowLeft', () => {
    const onSelect = vi.fn();
    const el = mount(h(Calendar, { value: '2026-12-16', min: '2026-12-16', onSelect }));
    const grid = el.querySelector('[role="grid"]')!;
    const minDay = el.querySelector<HTMLButtonElement>('[data-day="2026-12-16"]')!;
    expect(minDay.tabIndex).toBe(0);
    expect(minDay.disabled).toBe(false);

    act(() => {
      minDay.focus();
      grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    });
    const prevDay = el.querySelector<HTMLButtonElement>('[data-day="2026-12-15"]')!;
    expect(prevDay.disabled).toBe(true);
    expect(prevDay.tabIndex).toBe(-1);
    expect(minDay.tabIndex).toBe(0);
    expect(document.activeElement).toBe(minDay);
  });
});

describe('CommandPalette keyboard selection', () => {
  it('navigates to the focused option on activation and preserves Shift+Home/End text editing', () => {
    const client = new QueryClient();
    const onOpenChange = vi.fn();
    let currentPath = '/';
    function PathTracker() {
      currentPath = useLocation().pathname;
      return null;
    }
    mount(
      h(
        QueryClientProvider,
        { client },
        h(
          MemoryRouter,
          { initialEntries: ['/'] },
          h(PathTracker),
          h(CommandPalette, { open: true, onOpenChange }),
        ),
      ),
    );
    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input).toBeTruthy();
    expect(input.getAttribute('aria-label')).toBeTruthy();
    expect(input.getAttribute('aria-controls')).toBe('command-palette-list');

    const options = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    expect(options.length).toBeGreaterThan(2);
    expect(input.getAttribute('aria-activedescendant')).toBe(options[0].id);

    const groups = Array.from(document.querySelectorAll('[role="group"]'));
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) {
      const id = g.getAttribute('aria-labelledby')!;
      expect(id).not.toMatch(/\s/);
      expect(document.getElementById(id)?.textContent?.trim()).toBeTruthy();
    }

    // Shift+End must not hijack text selection to move active result.
    let shiftEnd!: KeyboardEvent;
    act(() => {
      shiftEnd = new KeyboardEvent('keydown', { key: 'End', shiftKey: true, bubbles: true, cancelable: true });
      input.dispatchEvent(shiftEnd);
    });
    expect(shiftEnd.defaultPrevented).toBe(false);
    expect(input.getAttribute('aria-activedescendant')).toBe(options[0].id);

    // ArrowDown moves selection to option #2 ("Skema"), Enter on input opens /schedule.
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    });
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1].id);

    // Focusing option #3 ("Opgaver") syncs active; Dialog.Content does NOT hijack Enter on option #3.
    let optionEnter!: KeyboardEvent;
    act(() => {
      options[2].focus();
      optionEnter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      options[2].dispatchEvent(optionEnter);
    });
    expect(optionEnter.defaultPrevented).toBe(false);
    expect(options[2].getAttribute('aria-selected')).toBe('true');

    // Activating option #3 navigates to /assignments rather than option #1 (/).
    act(() => {
      options[2].click();
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(currentPath).toBe('/assignments');
  });
});

describe('Live status & error primitives', () => {
  it('marks ErrorState as alert and SkeletonRows as status', () => {
    const el = mount(
      h('div', null, h(ErrorState, { error: new Error('Netværksfejl') }), h(SkeletonRows, { rows: 2 })),
    );
    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Netværksfejl');
    const status = el.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-busy')).toBe('true');
    expect(status?.textContent).toContain('Indlæser');
  });
});

describe('Route a11y & shortcuts setting', () => {
  it('updates document.title and re-announces consecutive routes even with the same title', async () => {
    function Harness() {
      const mainRef = useRef<HTMLElement>(null);
      const navigate = useNavigate();
      const announcement = useRouteA11y(mainRef);
      return h(
        'div',
        null,
        h('button', { type: 'button', 'data-to': '/messages', onClick: () => navigate('/messages') }, 'Msg'),
        h('button', { type: 'button', 'data-to': '/messages/123', onClick: () => navigate('/messages/123') }, 'Thread'),
        h('div', { 'data-testid': 'ann', role: 'status' }, announcement),
        h('main', { ref: mainRef, tabIndex: -1 }, 'Body'),
      );
    }
    const el = mount(h(MemoryRouter, { initialEntries: ['/'] }, h(Harness)));
    expect(document.title).toBe('Overblik · Lectiomizer');
    expect(el.querySelector('[data-testid="ann"]')?.textContent).toBe('');

    act(() => {
      el.querySelector<HTMLButtonElement>('[data-to="/messages"]')!.click();
    });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    });
    expect(document.title).toBe('Beskeder · Lectiomizer');
    expect(el.querySelector('[data-testid="ann"]')?.textContent).toBe('Beskeder');

    // Navigating to /messages/123 clears announcement synchronously first, then repopulates on rAF.
    act(() => {
      el.querySelector<HTMLButtonElement>('[data-to="/messages/123"]')!.click();
    });
    expect(el.querySelector('[data-testid="ann"]')?.textContent).toBe('');
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    });
    expect(el.querySelector('[data-testid="ann"]')?.textContent).toBe('Beskeder');
  });

  it('defaults keyboardShortcutsOn to true and respects false', () => {
    expect(keyboardShortcutsOn({})).toBe(true);
    expect(keyboardShortcutsOn({ keyboardShortcuts: true })).toBe(true);
    expect(keyboardShortcutsOn({ keyboardShortcuts: false })).toBe(false);
  });
});

describe('RichText sanitize accessibility', () => {
  it('demotes embedded headings to avoid duplicate h1s and preserves table header scope', () => {
    const src = document.createElement('div');
    src.innerHTML =
      '<h1>Lærer-overskrift</h1><h2>Underoverskrift</h2><table><tr><th scope="col">Hold</th><th scope="invalid">X</th></tr></table>';
    const out = document.createElement('div');
    out.innerHTML = sanitize(src);

    expect(out.querySelector('h1')).toBeNull();
    expect(out.querySelector('h2')).toBeNull();
    const h3 = out.querySelector('h3');
    const h4 = out.querySelector('h4');
    expect(h3?.textContent).toBe('Lærer-overskrift');
    expect(h3?.getAttribute('data-heading')).toBe('1');
    expect(h4?.textContent).toBe('Underoverskrift');
    expect(h4?.getAttribute('data-heading')).toBe('2');

    const ths = Array.from(out.querySelectorAll('th'));
    expect(ths[0].getAttribute('scope')).toBe('col');
    expect(ths[1].hasAttribute('scope')).toBe(false);
  });
});
