import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

export interface Crumb {
  label: string;
  /** Omit for the current page. */
  href?: string;
}

export interface PageHeaderProps {
  /** Already translated page title (the page's one h1). */
  title: ReactNode;
  description?: ReactNode;
  breadcrumbs?: readonly Crumb[];
  /** Buttons for the page; wrap under the title on phones. */
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, breadcrumbs, actions, className }: PageHeaderProps) {
  const t = useTranslations('ui');
  return (
    <header className={cn('flex flex-col gap-3 pb-2 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label={t('breadcrumb.label')}>
            <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-muted-foreground">
              {breadcrumbs.map((c, i) => {
                const last = i === breadcrumbs.length - 1;
                return (
                  <li key={`${i}-${c.label}`} className="flex items-center gap-1">
                    {c.href && !last ? (
                      <Link href={c.href} className="inline-flex min-h-6 items-center rounded px-0.5 underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {c.label}
                      </Link>
                    ) : (
                      <span aria-current={last ? 'page' : undefined}>{c.label}</span>
                    )}
                    {last ? null : <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}
        <h1 className="break-words text-xl font-semibold leading-tight sm:text-[22px]">{title}</h1>
        {description ? <p className="max-w-3xl text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div> : null}
    </header>
  );
}
