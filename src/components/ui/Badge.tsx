import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export const badgeVariants = cva('inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-medium leading-none', {
  variants: {
    tone: {
      neutral: 'border-transparent bg-muted text-muted-foreground',
      primary: 'border-transparent bg-primary-soft text-primary-dark',
      accent: 'border-transparent bg-accent-soft text-accent',
      success: 'border-transparent bg-success-soft text-success',
      warning: 'border-transparent bg-warning-soft text-warning',
      danger: 'border-transparent bg-danger-soft text-danger',
    },
    size: { sm: 'min-h-5 px-2 py-0.5 text-xs', md: 'min-h-6 px-2.5 py-1 text-xs font-semibold' },
  },
  defaultVariants: { tone: 'neutral', size: 'md' },
});

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

/** Small label for counts, categories and tags. For a record's state use StatusPill. */
export function Badge({ className, tone, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone, size }), className)} {...props} />;
}
