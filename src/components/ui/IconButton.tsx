'use client';

import { forwardRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button, type ButtonProps } from './Button';

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'fullWidth' | 'asChild'> {
  /** Accessible name (already translated). Required: an icon alone has no label. */
  label: string;
  icon: ReactNode;
}

const square = { sm: 'min-w-touch px-0', md: 'min-w-control px-0', lg: 'min-w-control-lg px-0' } as const;

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = 'md', variant = 'ghost', className, ...props },
  ref,
) {
  return (
    <Button ref={ref} variant={variant} size={size} aria-label={label} title={label} className={cn(square[size ?? 'md'], className)} {...props}>
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </Button>
  );
});
