import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

type Box = { left: number; top: number; width: number; height: number };

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  'aria-label': ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: React.ReactNode; count?: number; ariaLabel?: string }>;
  className?: string;
  'aria-label'?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The white "thumb" under the selected option is one element that slides between options
  // (a CSS transition, so a quick second tap retargets it mid-way). Measured before paint;
  // it only animates once it has a first position, so it never flies in from the corner.
  const [box, setBox] = useState<Box | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
      const next = el ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : null;
      setBox((prev) => (prev && next && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    for (const el of root.children) observer.observe(el);
    return () => observer.disconnect();
  }, [value, options.length]);

  useLayoutEffect(() => {
    if (!box || animate) return;
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, [box, animate]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!options.length) return;
    const current = Math.max(0, options.findIndex((o) => o.value === value));
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    if (next == null) return;
    e.preventDefault();
    onChange(options[next].value);
    const radios = ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  };

  const hasSelected = options.some((o) => o.value === value);

  return (
    <div ref={ref} role="radiogroup" aria-label={ariaLabel} onKeyDown={onKeyDown} className={cn('relative inline-flex items-center gap-0.5 rounded-lg bg-surface-3/70 p-0.5 mobile:rounded-xl', className)}>
      {box && (
        <span
          aria-hidden
          className={cn('pointer-events-none absolute top-0 left-0 rounded-md bg-surface shadow-card ring-1 ring-border mobile:rounded-[10px]', animate && 'transition-[translate,width,height] duration-250 ease-out motion-reduce:transition-none')}
          style={{ translate: `${box.left}px ${box.top}px`, width: box.width, height: box.height }}
        />
      )}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.ariaLabel}
            tabIndex={on || (!hasSelected && i === 0) ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors mobile:h-10 mobile:text-[14.5px]',
              on ? 'text-fg' : 'text-fg-muted hover:text-fg',
              // Until the thumb is measured (first paint without layout), the option draws its own.
              on && !box && 'bg-surface shadow-card ring-1 ring-border',
            )}
          >
            {o.label}
            {o.count != null && <span className={cn('tabular-nums text-[11.5px]', on ? 'text-fg-muted' : 'text-fg-subtle')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
