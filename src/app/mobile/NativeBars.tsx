// The bars drawn by the native shell (UITabBar/UINavigationBar, Material): this
// only tells NativeChrome what to show and listens for taps. Renders nothing.
import { useEffect, useRef } from 'react';
import { NativeChrome, type NativeIcon } from '@/mobile/plugins';
import type { BarsProps } from './bars';
import type { TabId } from './tabs';

// A bar that fails to update must not take the page down with it.
const quiet = (call: Promise<unknown>) => void call.catch(() => {});

/** The accent as #rrggbb. It is an oklch() token in app.css, so let a canvas do the conversion. */
function accentHex(): string | undefined {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.fillStyle = '#010203';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim();
  if (ctx.fillStyle === '#010203') return undefined; // the colour wasn't understood: let the shell keep its own
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function NativeBars(props: BarsProps) {
  const { tabs, selected, title, canGoBack, canSystemBack, actions, tabBar, topBar, theme } = props;
  const latest = useRef(props);
  latest.current = props;

  const tabList = JSON.stringify(tabs.map((t) => ({ id: t.id, title: t.title, icon: t.id satisfies NativeIcon, badge: t.badge ?? '' })));
  useEffect(() => {
    quiet(NativeChrome.setTabs({ tabs: JSON.parse(tabList), selected: latest.current.selected }));
  }, [tabList]);
  useEffect(() => {
    quiet(NativeChrome.selectTab({ id: selected }));
  }, [selected]);

  const actionList = JSON.stringify(actions.map((a) => ({ id: a.id, icon: a.icon satisfies NativeIcon, label: a.label })));
  useEffect(() => {
    // A page gives its own title a moment after it mounts; wait a frame so the bar is told once per page.
    const frame = requestAnimationFrame(() => quiet(NativeChrome.setTopBar({ title, canGoBack, actions: JSON.parse(actionList) })));
    return () => cancelAnimationFrame(frame);
  }, [title, canGoBack, actionList]);
  useEffect(() => {
    quiet(NativeChrome.setCanGoBack({ canGoBack: canSystemBack }));
  }, [canSystemBack]);

  const shown = useRef(false);
  useEffect(() => {
    // No animation for the first appearance: the bars belong to the app from the start.
    quiet(NativeChrome.setVisibility({ tabBar, topBar, animated: shown.current }));
    shown.current = true;
  }, [tabBar, topBar]);
  // Leaving the app's pages (another school, logged out): back to no bars.
  useEffect(() => () => quiet(NativeChrome.setVisibility({ tabBar: false, topBar: false, animated: false })), []);

  // The accent and light/dark are classes and attributes on <html> (SettingsProvider); follow them as they change.
  useEffect(() => {
    const send = () => quiet(NativeChrome.setTheme({ mode: latest.current.theme, accent: accentHex() }));
    send();
    const observer = new MutationObserver(send);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-accent'] });
    return () => observer.disconnect();
  }, [theme]);

  useEffect(() => {
    const handles = [
      NativeChrome.addListener('tabSelected', (e) => latest.current.onTab(e.id as TabId)),
      NativeChrome.addListener('backTapped', () => latest.current.onBack()),
      NativeChrome.addListener('actionTapped', (e) => latest.current.actions.find((a) => a.id === e.id)?.onSelect()),
    ];
    return () => handles.forEach((handle) => void handle.then((h) => h.remove()).catch(() => {}));
  }, []);

  return null;
}
