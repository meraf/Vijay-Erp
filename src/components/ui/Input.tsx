'use client';

import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';
import { controlBase, controlBorder } from './styles';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, invalid, id, required, ...props }, ref) {
  const f = useFieldProps({ id, invalid, required, 'aria-describedby': props['aria-describedby'] });
  return (
    <input
      ref={ref}
      {...props}
      id={f.id}
      required={f.required || undefined}
      aria-invalid={f['aria-invalid']}
      aria-required={f['aria-required']}
      aria-describedby={f['aria-describedby']}
      className={cn(controlBase, controlBorder(f.invalid), className)}
    />
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, invalid, id, required, rows = 3, ...props },
  ref,
) {
  const f = useFieldProps({ id, invalid, required, 'aria-describedby': props['aria-describedby'] });
  return (
    <textarea
      ref={ref}
      rows={rows}
      {...props}
      id={f.id}
      required={f.required || undefined}
      aria-invalid={f['aria-invalid']}
      aria-required={f['aria-required']}
      aria-describedby={f['aria-describedby']}
      className={cn(controlBase, 'py-2 leading-relaxed', controlBorder(f.invalid), className)}
    />
  );
});
