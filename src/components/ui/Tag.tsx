'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { badgeVariants } from './Badge';
import type { VariantProps } from 'class-variance-authority';

export interface TagProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'>, VariantProps<typeof badgeVariants> {
  /** Already translated text. */
  label: string;
  /** Adds a remove button (a 44 px touch area around a small cross). */
  onRemove?: () => void;
}

/** A label the user can take away again, such as an applied filter. Use Badge for plain counts and categories. */
export function Tag({ label, onRemove, tone, size = 'md', className, ...props }: TagProps) {
  const t = useTranslations('ui');
  return (
    <span className={cn(badgeVariants({ tone, size }), 'max-w-full gap-1 whitespace-normal break-words leading-tight', className)} {...props}>
      <span className="min-w-0 break-words">{label}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={t('tag.remove', { label })}
          onClick={onRemove}
          className="-me-1.5 relative inline-flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring before:absolute before:-inset-2.5 before:content-['']"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}
