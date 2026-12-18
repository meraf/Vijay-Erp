'use client';

import * as RC from '@radix-ui/react-checkbox';
import * as RS from '@radix-ui/react-switch';
import { Check, Minus } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';

interface RowProps {
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  name?: string;
  className?: string;
}

export interface CheckboxProps extends RowProps {
  checked: boolean | 'indeterminate';
  onCheckedChange: (checked: boolean) => void;
}

const row = 'flex min-h-touch w-full cursor-pointer items-start gap-3 rounded-md py-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60';
const labelText = 'text-base leading-snug text-foreground';

export function Checkbox({ label, description, checked, onCheckedChange, disabled, invalid, id, name, className }: CheckboxProps) {
  const auto = useId();
  const f = useFieldProps({ id: id ?? auto, invalid });
  return (
    <div className={cn(row, className)}>
      <RC.Root
        id={f.id}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-invalid={f['aria-invalid']}
        aria-describedby={description ? `${f.id}-desc` : undefined}
        onCheckedChange={(c) => onCheckedChange(c === true)}
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-sm border-2 bg-card transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary',
          f.invalid ? 'border-danger' : 'border-input',
        )}
      >
        <RC.Indicator className="text-primary-foreground">
          {checked === 'indeterminate' ? <Minus className="size-5" aria-hidden="true" /> : <Check className="size-5" aria-hidden="true" />}
        </RC.Indicator>
      </RC.Root>
      <label htmlFor={f.id} className="flex min-w-0 flex-1 cursor-[inherit] flex-col">
        <span className={labelText}>{label}</span>
        {description ? (
          <span id={`${f.id}-desc`} className="text-sm text-muted-foreground">
            {description}
          </span>
        ) : null}
      </label>
    </div>
  );
}

export interface SwitchProps extends RowProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function Switch({ label, description, checked, onCheckedChange, disabled, invalid, id, name, className }: SwitchProps) {
  const auto = useId();
  const f = useFieldProps({ id: id ?? auto, invalid });
  return (
    <div className={cn(row, 'items-center justify-between', className)}>
      <label htmlFor={f.id} className="flex min-w-0 flex-1 cursor-[inherit] flex-col">
        <span className={labelText}>{label}</span>
        {description ? (
          <span id={`${f.id}-desc`} className="text-sm text-muted-foreground">
            {description}
          </span>
        ) : null}
      </label>
      <RS.Root
        id={f.id}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-describedby={description ? `${f.id}-desc` : undefined}
        onCheckedChange={onCheckedChange}
        className={cn(
          'relative h-8 w-14 shrink-0 rounded-full border-2 border-transparent transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'data-[state=checked]:bg-success data-[state=unchecked]:bg-border-strong',
        )}
      >
        <RS.Thumb className="pointer-events-none block size-6 rounded-full bg-white shadow-md transition-transform data-[state=checked]:translate-x-6 data-[state=unchecked]:translate-x-0 rtl:data-[state=checked]:-translate-x-6" />
      </RS.Root>
    </div>
  );
}
