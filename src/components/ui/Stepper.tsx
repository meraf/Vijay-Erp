'use client';

import { AlertTriangle, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type StepStatus = 'complete' | 'current' | 'upcoming' | 'error';

export interface StepperStep {
  id: string;
  /** Already translated. */
  label: string;
  description?: ReactNode;
  /** Overrides the status worked out from `current`. */
  status?: StepStatus;
}

export interface StepperProps {
  steps: readonly StepperStep[];
  /** Id of the active step. */
  current: string;
  /** When set, finished steps become buttons that go back. */
  onStepClick?: (id: string) => void;
  /** Always stack steps vertically (default: vertical on phones, horizontal from sm). */
  vertical?: boolean;
  label?: string;
  className?: string;
}

export function Stepper({ steps, current, onStepClick, vertical = false, label, className }: StepperProps) {
  const t = useTranslations('ui');
  const at = Math.max(0, steps.findIndex((s) => s.id === current));

  return (
    <ol aria-label={label ?? t('stepper.label')} className={cn('flex gap-3', vertical ? 'flex-col' : 'flex-col sm:flex-row sm:gap-2', className)}>
      {steps.map((step, i) => {
        const status: StepStatus = step.status ?? (i < at ? 'complete' : i === at ? 'current' : 'upcoming');
        const clickable = Boolean(onStepClick) && status === 'complete';
        const marker = (
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
              status === 'complete' && 'border-success bg-success text-success-foreground',
              status === 'current' && 'border-primary bg-primary text-primary-foreground',
              status === 'upcoming' && 'border-border-strong bg-card text-muted-foreground',
              status === 'error' && 'border-danger bg-danger text-danger-foreground',
            )}
          >
            {status === 'complete' ? <Check className="size-5" /> : status === 'error' ? <AlertTriangle className="size-5" /> : i + 1}
          </span>
        );
        const text = (
          <span className="flex min-w-0 flex-col text-start">
            <span className={cn('break-words text-base font-semibold leading-snug', status === 'upcoming' && 'text-muted-foreground')}>{step.label}</span>
            {step.description ? <span className="break-words text-sm text-muted-foreground">{step.description}</span> : null}
            <span className="sr-only">
              {t('stepper.stepOf', { n: i + 1, total: steps.length })}, {t(`stepper.${status}`)}
            </span>
          </span>
        );
        return (
          <li key={step.id} aria-current={status === 'current' ? 'step' : undefined} className={cn('flex min-w-0 items-start sm:flex-1', vertical ? '' : 'sm:gap-2')}>
            {clickable ? (
              <button type="button" onClick={() => onStepClick?.(step.id)} className={cn('flex min-h-touch items-start gap-3 rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', !vertical && 'sm:flex-col sm:gap-2')}>
                {marker}
                {text}
              </button>
            ) : (
              <div className={cn('flex items-start gap-3', !vertical && 'sm:flex-col sm:gap-2')}>
                {marker}
                {text}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
