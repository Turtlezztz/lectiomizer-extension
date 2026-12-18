// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Story, type Slide } from '@/features/wrapped/Story';
import { keyboardShortcutsOn } from '@/lib/settings';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('keyboardShortcutsOn', () => {
  it('is on by default and respects an explicit opt-out', () => {
    expect(keyboardShortcutsOn({})).toBe(true);
    expect(keyboardShortcutsOn({ keyboardShortcuts: undefined })).toBe(true);
    expect(keyboardShortcutsOn({ keyboardShortcuts: true })).toBe(true);
    expect(keyboardShortcutsOn({ keyboardShortcuts: false })).toBe(false);
  });
});

describe('Story under prefers-reduced-motion', () => {
  let reduce = false;
  let listeners: Array<() => void> = [];
  let frames: Array<{ id: number; cb: FrameRequestCallback }> = [];
  let nextId = 0;
  let now = 0;
  let mounted: { root: Root; el: HTMLElement } | null = null;

  const setReduce = (value: boolean) => {
    reduce = value;
    act(() => listeners.forEach((l) => l()));
  };
  // Runs animation frames until `ms` of simulated time has passed.
  const advance = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      now += 100;
      const run = frames;
      frames = [];
      act(() => run.forEach((f) => f.cb(now)));
    }
  };

  beforeEach(() => {
    reduce = false;
    listeners = [];
    frames = [];
    now = 0;
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return query.includes('prefers-reduced-motion') && reduce;
      },
      media: query,
      addEventListener: (_: string, l: () => void) => listeners.push(l),
      removeEventListener: (_: string, l: () => void) => (listeners = listeners.filter((x) => x !== l)),
    }));
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = ++nextId;
      frames.push({ id, cb });
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => (frames = frames.filter((f) => f.id !== id)));
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    if (mounted) {
      act(() => mounted!.root.unmount());
      mounted.el.remove();
      mounted = null;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const theme = { bg: '#000', fg: '#fff', accent: '#f00', blobs: ['#111', '#222'] as [string, string] };
  const slides: Slide[] = ['Et', 'To', 'Tre'].map((t) => ({ id: t, theme, content: h('p', null, `Slide ${t}`), duration: 1000 }));

  const mount = () => {
    const el = document.body.appendChild(document.createElement('div'));
    const root = createRoot(el);
    act(() => root.render(h(Story, { slides, onClose: () => {}, label: 'Wrapped' })));
    mounted = { root, el };
  };
  const text = () => document.body.textContent ?? '';
  const pauseButton = () => document.querySelector('button[aria-label="Pause"]');

  it('does not auto-advance and hides the pause button when reduced motion is on', () => {
    reduce = true;
    mount();
    expect(text()).toContain('Slide Et');
    expect(pauseButton()).toBeNull();
    advance(5000);
    expect(text()).toContain('Slide Et');
    expect(text()).not.toContain('Slide To');
  });

  it('auto-advances normally without reduced motion', () => {
    mount();
    expect(pauseButton()).not.toBeNull();
    advance(1500);
    expect(text()).toContain('Slide To');
  });

  it('stops and resumes auto-advance when the preference changes', () => {
    mount();
    setReduce(true);
    expect(pauseButton()).toBeNull();
    advance(5000);
    expect(text()).toContain('Slide Et');

    setReduce(false);
    expect(pauseButton()).not.toBeNull();
    advance(1500);
    expect(text()).toContain('Slide To');
  });

  it('ignores Space on manual slides so it cannot pause a timer that is not running', () => {
    reduce = true;
    mount();
    const ev = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    act(() => window.dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(false);
  });
});
