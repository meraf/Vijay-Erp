import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

const fillVariants = cva('h-full rounded-full transition-[width] duration-300', {
  variants: { tone: { primary: 'bg-primary', success: 'bg-success-solid', warning: 'bg-warning-solid', danger: 'bg-danger-solid' } },
  defaultVariants: { tone: 'primary' },
});

export interface ProgressBarProps extends VariantProps<typeof fillVariants> {
  /** Current amount. Omit for an indeterminate bar. */
  value?: number;
  max?: number;
  /** Accessible name (translated), for example "Upload progress". */
  label: string;
  /** Show the rounded percentage next to the bar. */
  showValue?: boolean;
  className?: string;
}

export function ProgressBar({ value, max = 100, label, tone, showValue = false, className }: ProgressBarProps) {
  const determinate = value !== undefined && Number.isFinite(value) && max > 0;
  const pct = determinate ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={determinate ? Math.min(max, Math.max(0, value)) : undefined}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={cn(fillVariants({ tone }), determinate ? '' : 'w-full animate-pulse')} style={determinate ? { width: `${pct}%` } : undefined} />
      </div>
      {showValue && determinate ? <span className="w-12 shrink-0 text-end text-sm tabular-nums text-muted-foreground">{Math.round(pct)}%</span> : null}
    </div>
  );
}
