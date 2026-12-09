// A panel that slides up from the bottom of the screen: the phone's popout for
// details that shouldn't take room on the page (the schedule's day notes …).
import type { ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './button';

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 data-[state=open]:animate-[sheet-fade_180ms_ease-out]" />
        <Dialog.Content
          {...(!description && { 'aria-describedby': undefined })}
          className={cn(
            // Floats above the phone app's bottom bar (--chrome-bottom) and clear of the side insets.
            'fixed inset-x-2 bottom-[calc(var(--chrome-bottom)+0.5rem)] z-50 mx-auto flex max-h-[min(75dvh,calc(var(--page-height)-2rem))] max-w-[560px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop outline-none',
            'data-[state=open]:animate-[sheet-up_240ms_cubic-bezier(0.2,0.9,0.3,1)] motion-reduce:data-[state=open]:animate-none',
            className,
          )}
        >
          <style>{'@keyframes sheet-up{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}@keyframes sheet-fade{from{opacity:0}to{opacity:1}}'}</style>
          <div className="flex items-start gap-2 border-b border-border py-3 pr-2 pl-4">
            <div className="min-w-0 flex-1 pt-1">
              <Dialog.Title className="text-[16px] font-semibold tracking-[-0.01em]">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-[13px] text-fg-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Luk">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
