import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'neutral';

const pill: Record<StatusTone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-accent-soft text-accent',
  brand: 'bg-primary-soft text-primary-dark',
  neutral: 'bg-muted text-muted-foreground',
};
const dot: Record<StatusTone, string> = {
  success: 'bg-success-solid',
  warning: 'bg-warning-solid',
  danger: 'bg-danger-solid',
  info: 'bg-accent',
  brand: 'bg-primary',
  neutral: 'bg-muted-subtle',
};

export interface StatusPillProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
  /** Show the colour dot. The label always carries the meaning, so colour is never the only signal. */
  showDot?: boolean;
}

/** Semantic state of a record (on hold, released, paid ...). Soft background, dark text, small dot (Figma "Badge"). */
export function StatusPill({ tone = 'neutral', showDot = true, className, children, ...props }: StatusPillProps) {
  return (
    <span
      data-tone={tone}
      className={cn('inline-flex min-h-6 max-w-full items-center gap-1.5 whitespace-nowrap rounded-full max-sm:whitespace-normal max-sm:rounded-lg max-sm:text-start max-sm:leading-snug px-2.5 py-1 text-xs font-semibold leading-none', pill[tone], className)}
      {...props}
    >
      {showDot ? <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', dot[tone])} /> : null}
      {children}
    </span>
  );
}
