import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** Placeholder block while data loads. Size it with className (h-4 w-32 ...). Hidden from screen readers; announce loading on the container with aria-busy. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-md bg-muted', className)} {...props} />;
}
