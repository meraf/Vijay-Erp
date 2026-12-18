import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export const badgeVariants = cva('inline-flex items-center gap-1 whitespace-nowrap rounded-full border font-medium leading-none', {
  variants: {
    tone: {
      neutral: 'border-border bg-muted text-foreground',
      primary: 'border-primary/30 bg-primary-soft text-foreground',
      accent: 'border-accent/30 bg-accent-soft text-foreground',
      success: 'border-success/30 bg-success-soft text-foreground',
      warning: 'border-warning/40 bg-warning-soft text-foreground',
      danger: 'border-danger/30 bg-danger-soft text-foreground',
    },
    size: { sm: 'min-h-5 px-2 py-0.5 text-xs', md: 'min-h-6 px-2.5 py-1 text-sm' },
  },
  defaultVariants: { tone: 'neutral', size: 'md' },
});

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

/** Small label for counts, categories and tags. For a record's state use StatusPill. */
export function Badge({ className, tone, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone, size }), className)} {...props} />;
}
