'use client';

import * as RR from '@radix-ui/react-radio-group';
import { type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';

export interface SegmentOption {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: readonly SegmentOption[];
  /** 'lg' gives 56 px high segments for gloved or dusty hands. */
  size?: 'md' | 'lg';
  fullWidth?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

/** Operator-friendly single choice: big touch segments, arrow-key navigation, one tap to select. */
export function SegmentedControl({ value, onValueChange, options, size = 'lg', fullWidth = true, disabled, invalid, id, className, ...rest }: SegmentedControlProps) {
  const f = useFieldProps({ id, invalid });
  return (
    <RR.Root
      id={f.id}
      value={value ?? ''}
      onValueChange={onValueChange}
      disabled={disabled}
      orientation="horizontal"
      aria-label={rest['aria-label']}
      aria-labelledby={rest['aria-labelledby']}
      aria-invalid={f['aria-invalid']}
      aria-describedby={f['aria-describedby']}
      className={cn(
        'inline-flex flex-wrap gap-1 rounded-lg border bg-muted p-1',
        f.invalid ? 'border-danger' : 'border-border',
        fullWidth ? 'w-full' : 'w-fit',
        className,
      )}
    >
      {options.map((o) => (
        <RR.Item
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          className={cn(
            'inline-flex flex-1 basis-0 items-center justify-center gap-2 rounded-md px-4 text-center font-semibold leading-tight transition-colors',
            'min-w-[6rem] text-foreground hover:bg-card/70 disabled:cursor-not-allowed disabled:opacity-50',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
            'data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:shadow-md',
            size === 'lg' ? 'min-h-[3.5rem] text-lg' : 'min-h-touch text-base',
          )}
        >
          {o.icon ? (
            <span aria-hidden="true" className="inline-flex">
              {o.icon}
            </span>
          ) : null}
          <span>{o.label}</span>
        </RR.Item>
      ))}
    </RR.Root>
  );
}
