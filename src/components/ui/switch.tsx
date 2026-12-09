import { cn } from '@/lib/cn';

export function Switch({ checked, onChange, disabled, label, className }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        // On the phone the switch is larger and its tap area reaches a little past it (the ::after).
        "relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors disabled:opacity-50 mobile:h-[30px] mobile:w-[50px] mobile:after:absolute mobile:after:-inset-2 mobile:after:content-['']",
        checked ? 'bg-accent' : 'bg-border-strong',
        className,
      )}
    >
      <span className={cn('inline-block size-[18px] rounded-full bg-white shadow-sm transition-transform mobile:size-[26px]', checked ? 'translate-x-[18px] mobile:translate-x-[22px]' : 'translate-x-[2px]')} />
    </button>
  );
}
