import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Usually a Button. */
  action?: ReactNode;
  /** Heading level of the title. */
  as?: 'h2' | 'h3' | 'h4';
  className?: string;
}

/** What a list or page shows when there is nothing to show yet, with the next step. */
export function EmptyState({ icon, title, description, action, as: Tag = 'h3', className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-3 rounded-xl border border-dashed border-border-strong px-6 py-10 text-center', className)}>
      {icon ? (
        <span aria-hidden="true" className="inline-flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground [&>svg]:size-7">
          {icon}
        </span>
      ) : null}
      <Tag className="text-lg font-semibold">{title}</Tag>
      {description ? <p className="max-w-md text-base text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
