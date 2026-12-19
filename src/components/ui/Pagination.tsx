'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { controlBase, controlBorder } from './styles';
import { clampPage, pageCount, pageRange, pageWindow } from './table-logic';

export interface PaginationProps {
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: readonly number[];
  className?: string;
}

export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, pageSizeOptions = [10, 25, 50, 100], className }: PaginationProps) {
  const t = useTranslations('ui');
  const pages = pageCount(total, pageSize);
  const current = clampPage(page, total, pageSize);
  const { from, to } = pageRange(current, pageSize, total);
  const atStart = current <= 1;
  const atEnd = current >= pages;

  return (
    <nav aria-label={t('pagination.label')} className={cn('flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between', className)}>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total > 0 ? t('pagination.range', { from, to, total }) : t('pagination.none')}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
        {onPageSizeChange ? (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>{t('pagination.perPage')}</span>
            <select
              className={cn(controlBase, controlBorder(false), 'w-auto py-0')}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {Array.from(new Set([...pageSizeOptions, pageSize])).sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex items-center gap-1">
          <IconButton className="hidden sm:inline-flex" variant="outline" label={t('pagination.first')} icon={<ChevronsLeft className="size-5 rtl:rotate-180" />} disabled={atStart} onClick={() => onPageChange(1)} />
          <IconButton variant="outline" label={t('pagination.previous')} icon={<ChevronLeft className="size-5 rtl:rotate-180" />} disabled={atStart} onClick={() => onPageChange(current - 1)} />
          <ol className="hidden items-center gap-1 sm:flex">
            {pageWindow(current, pages).map((item, i) =>
              item === 'gap' ? (
                <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted-foreground">
                  …
                </li>
              ) : (
                <li key={item}>
                  <Button
                    size="sm"
                    variant={item === current ? 'primary' : 'ghost'}
                    className="min-w-touch px-2"
                    aria-label={t('pagination.goToPage', { page: item })}
                    aria-current={item === current ? 'page' : undefined}
                    onClick={() => onPageChange(item)}
                  >
                    {item}
                  </Button>
                </li>
              ),
            )}
          </ol>
          <span className="px-2 text-sm font-medium sm:hidden">{t('pagination.page', { page: current, pages })}</span>
          <IconButton variant="outline" label={t('pagination.next')} icon={<ChevronRight className="size-5 rtl:rotate-180" />} disabled={atEnd} onClick={() => onPageChange(current + 1)} />
          <IconButton className="hidden sm:inline-flex" variant="outline" label={t('pagination.last')} icon={<ChevronsRight className="size-5 rtl:rotate-180" />} disabled={atEnd} onClick={() => onPageChange(pages)} />
        </div>
      </div>
    </nav>
  );
}
