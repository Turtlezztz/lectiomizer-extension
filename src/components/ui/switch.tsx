import { cn } from '@/lib/cn';
import { platformHost } from '@/lib/platform';

export function Switch({ checked, onChange, disabled, label, className }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        platformHost()?.haptic('selection');
        onChange(!checked);
      }}
      className={cn(
        // On the phone the switch is larger and its tap area reaches a little past it (the ::after).
        "group relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 mobile:h-[30px] mobile:w-[50px] mobile:after:absolute mobile:after:-inset-2 mobile:after:content-['']",
        checked ? 'bg-accent' : 'bg-control-border',
        className,
      )}
    >
      {/* Held down, the knob stretches toward the side it will travel to (as on iOS); on the far side it
          grows leftward, so its outer edge stays put. */}
      <span
        aria-hidden
        className={cn(
          'inline-block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.2),0_0_0_0.5px_rgb(0_0_0/0.04)] transition-[translate,width] duration-250 ease-out group-active:w-[22px] mobile:h-[26px] mobile:w-[26px] mobile:group-active:w-[32px]',
          checked ? 'translate-x-[18px] group-active:translate-x-[14px] mobile:translate-x-[22px] mobile:group-active:translate-x-[16px]' : 'translate-x-[2px]',
        )}
      />
    </button>
  );
}
