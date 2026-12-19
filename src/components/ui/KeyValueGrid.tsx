import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface KeyValueItem {
  id?: string;
  /** Already translated label. */
  label: string;
  value: ReactNode;
  /** Take the full row. */
  wide?: boolean;
  /** Leave the item out (for example a permission-gated field). */
  hidden?: boolean;
}

export interface KeyValueGridProps {
  items: readonly KeyValueItem[];
  /** Columns from the sm breakpoint up; phones always use one. */
  columns?: 1 | 2 | 3;
  className?: string;
}

const cols = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3' } as const;
const isBlank = (v: ReactNode) => v === null || v === undefined || v === false || v === '';

/** Read-only label/value pairs for detail pages. Empty values show a dash. */
export function KeyValueGrid({ items, columns = 2, className }: KeyValueGridProps) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-4', cols[columns], className)}>
      {items
        .filter((i) => !i.hidden)
        .map((item, index) => (
          <div key={item.id ?? `${index}-${item.label}`} className={cn('min-w-0', item.wide && 'sm:col-span-full')}>
            <dt className="text-sm text-muted-foreground">{item.label}</dt>
            <dd className="mt-0.5 break-words text-base font-medium">{isBlank(item.value) ? <span aria-hidden="true">—</span> : item.value}</dd>
          </div>
        ))}
    </dl>
  );
}
