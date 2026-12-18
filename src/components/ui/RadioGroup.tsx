'use client';

import * as RR from '@radix-ui/react-radio-group';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: readonly RadioOption[];
  orientation?: 'vertical' | 'horizontal';
  disabled?: boolean;
  invalid?: boolean;
  name?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

export function RadioGroup({ value, onValueChange, options, orientation = 'vertical', disabled, invalid, name, id, className, ...rest }: RadioGroupProps) {
  const auto = useId();
  const f = useFieldProps({ id: id ?? auto, invalid });
  return (
    <RR.Root
      id={f.id}
      value={value ?? ''}
      onValueChange={onValueChange}
      orientation={orientation}
      disabled={disabled}
      name={name}
      aria-label={rest['aria-label']}
      aria-labelledby={rest['aria-labelledby']}
      aria-invalid={f['aria-invalid']}
      aria-describedby={f['aria-describedby']}
      className={cn('flex gap-1', orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap gap-x-4', className)}
    >
      {options.map((o) => {
        const itemId = `${f.id}-${o.value}`;
        return (
          <div key={o.value} className="flex min-h-touch items-start gap-3 rounded-md py-2 has-[:disabled]:opacity-60">
            <RR.Item
              id={itemId}
              value={o.value}
              disabled={o.disabled}
              className={cn(
                'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border-2 bg-card',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                'data-[state=checked]:border-primary',
                f.invalid ? 'border-danger' : 'border-input',
              )}
            >
              <RR.Indicator className="size-3.5 rounded-full bg-primary" />
            </RR.Item>
            <label htmlFor={itemId} className="flex min-w-0 flex-1 cursor-pointer flex-col">
              <span className="text-base leading-snug text-foreground">{o.label}</span>
              {o.description ? <span className="text-sm text-muted-foreground">{o.description}</span> : null}
            </label>
          </div>
        );
      })}
    </RR.Root>
  );
}
