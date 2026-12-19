import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** A keyboard key, for shortcut hints: <Kbd>Esc</Kbd>. Key names are international, so they are not translated. */
export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn('inline-flex min-h-6 min-w-6 items-center justify-center rounded border border-border-strong border-b-2 bg-muted px-1.5 font-mono text-xs font-semibold text-foreground', className)}
      {...props}
    />
  );
}
