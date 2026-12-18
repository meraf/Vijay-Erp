'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

const spinnerVariants = cva('animate-spin text-primary', {
  variants: { size: { sm: 'size-4', md: 'size-6', lg: 'size-10' } },
  defaultVariants: { size: 'md' },
});

export interface SpinnerProps extends VariantProps<typeof spinnerVariants> {
  /** Accessible name (translated). Defaults to the shared "Loading…" text. */
  label?: string;
  className?: string;
}

export function Spinner({ size, label, className }: SpinnerProps) {
  const t = useTranslations('ui');
  return (
    <span role="status" aria-label={label ?? t('spinner.loading')} className="inline-flex">
      <Loader2 aria-hidden="true" className={cn(spinnerVariants({ size }), className)} />
    </span>
  );
}
