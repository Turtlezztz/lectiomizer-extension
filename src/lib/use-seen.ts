import { useEffect, useState } from 'react';

/**
 * True once the element has been on (or near) the screen; stays true.
 * Returns a callback ref, so it keeps working when the element is swapped.
 */
export function useSeen<T extends Element>(margin = '200px') {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') return setSeen(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen, margin]);
  return [setEl, seen] as const;
}
