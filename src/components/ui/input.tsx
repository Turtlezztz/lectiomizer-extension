import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const field = 'w-full rounded-lg border border-control-border bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle transition-colors outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-transparent hover:border-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/35';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  // 16px on the phone: iOS zooms the page when a smaller field gets focus.
  return <input ref={ref} className={cn(field, 'h-9 mobile:h-11 mobile:text-base', className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(field, 'min-h-24 py-2 leading-relaxed mobile:py-2.5 mobile:text-base', className)} {...props} />;
});
