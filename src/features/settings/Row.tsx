import type { ReactNode } from 'react';

/**
 * One settings row: label + optional hint on the left, the control on the right. Shared by every settings section.
 * `name` (the label when it is text) is what the settings search jumps to, see SettingsPage.
 */
export function Row({ label, hint, name, children }: { label: ReactNode; hint?: ReactNode; name?: string; children: ReactNode }) {
  return (
    <div data-setting={name ?? (typeof label === 'string' ? label : undefined)} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 mobile:px-4">
      <div className="min-w-0 flex-1 basis-56">
        <div className="text-[13.5px] font-medium text-fg mobile:text-[15px]">{label}</div>
        {hint && <div className="mt-0.5 text-[12.5px] text-fg-muted mobile:text-[13px]">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2 mobile:max-w-full mobile:flex-wrap">{children}</div>
    </div>
  );
}
