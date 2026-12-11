// How much of the page the phone's on-screen keyboard covers, so a page that fills
// the screen (the assistant, a message thread) can keep its composer above it.
// Android resizes the web view itself; iOS leaves it and only shrinks the visual
// viewport, which is what this measures. Always 0 in the extension.
import { useEffect, useState, type CSSProperties } from 'react';
import { isMobile } from '@/lib/platform';

export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!isMobile || !viewport) return;
    const measure = () => {
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      // Small differences are browser bars and rounding, not a keyboard.
      setInset(covered > 80 ? covered : 0);
    };
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);
  return inset;
}

/**
 * The height of a page that fills the screen between the phone app's bars. With the
 * keyboard up the tab bar is behind it, so only what the keyboard covers beyond the
 * bar is taken off. Pair with `keyboardStyle(useKeyboardInset())` on the same element.
 */
export const fillHeight = 'mobile:h-[calc(var(--page-height)-var(--page-title,0px)-max(0px,var(--keyboard-inset,0px)-var(--chrome-bottom)))]';
export const keyboardStyle = (inset: number): CSSProperties | undefined => (inset ? ({ '--keyboard-inset': `${inset}px` } as CSSProperties) : undefined);
