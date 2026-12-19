'use client';

import { ListFilter } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Badge } from './Badge';
import { Button } from './Button';

export interface FilterBarProps {
  /** Usually a SearchInput. Always visible. */
  search?: ReactNode;
  /** The filter controls (Select, DateField ...). Folded behind a button on phones. */
  children?: ReactNode;
  /** How many filters are set; drives the badge and the clear button. */
  activeCount?: number;
  onReset?: () => void;
  /** Extra actions on the right, for example a "New" button. */
  actions?: ReactNode;
  className?: string;
}

export function FilterBar({ search, children, activeCount = 0, onReset, actions, className }: FilterBarProps) {
  const t = useTranslations('ui');
  const [open, setOpen] = useState(false);
  const panel = useId();
  const hasFilters = Boolean(children);

  return (
    <div className={cn('flex flex-col gap-3 rounded-lg border border-border bg-card p-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {search ? <div className="min-w-0 flex-1 basis-56">{search}</div> : null}
        {hasFilters ? (
          <Button variant="outline" className="sm:hidden" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}>
            <ListFilter aria-hidden="true" className="size-5" />
            {open ? t('filter.hide') : t('filter.show')}
            {activeCount > 0 ? (
              <Badge tone="primary" size="sm" aria-label={t('filter.active', { count: activeCount })}>
                {activeCount}
              </Badge>
            ) : null}
          </Button>
        ) : null}
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {hasFilters ? (
        <div id={panel} className={cn('flex-col gap-3 sm:flex sm:flex-row sm:flex-wrap sm:items-end', open ? 'flex' : 'hidden')}>
          {children}
          {onReset && activeCount > 0 ? (
            <Button variant="ghost" onClick={onReset}>
              {t('filter.reset')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!hasFilters && onReset && activeCount > 0 ? (
        <div>
          <Button variant="ghost" size="sm" onClick={onReset}>
            {t('filter.reset')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
