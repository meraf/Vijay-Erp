import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const pill: Record<StatusTone, string> = {
  success: 'border-success/30 bg-success-soft',
  warning: 'border-warning/40 bg-warning-soft',
  danger: 'border-danger/30 bg-danger-soft',
  info: 'border-primary/30 bg-primary-soft',
  neutral: 'border-border bg-muted',
};
const dot: Record<StatusTone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-primary',
  neutral: 'bg-muted-foreground',
};

export interface StatusPillProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
  /** Show the colour dot. The label always carries the meaning, so colour is never the only signal. */
  showDot?: boolean;
}

/** Semantic state of a record (on hold, released, paid ...). The label is already-translated text. */
export function StatusPill({ tone = 'neutral', showDot = true, className, children, ...props }: StatusPillProps) {
  return (
    <span
      data-tone={tone}
      className={cn('inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-sm font-medium leading-none text-foreground', pill[tone], className)}
      {...props}
    >
      {showDot ? <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', dot[tone])} /> : null}
      {children}
    </span>
  );
}
