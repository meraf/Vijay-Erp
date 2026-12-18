'use client';

import * as RS from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';
import { controlBase, controlBorder } from './styles';

export interface SelectOption {
  /** Must not be an empty string (Radix reserves it). */
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  className?: string;
  'aria-label'?: string;
}

export function Select({ value, onValueChange, options, placeholder, disabled, invalid, required, id, name, className, ...rest }: SelectProps) {
  const f = useFieldProps({ id, invalid, required });
  return (
    <RS.Root value={value ?? ''} onValueChange={onValueChange} disabled={disabled} name={name} required={f.required}>
      <RS.Trigger
        id={f.id}
        aria-label={rest['aria-label']}
        aria-invalid={f['aria-invalid']}
        aria-required={f['aria-required']}
        aria-describedby={f['aria-describedby']}
        className={cn(controlBase, 'flex items-center justify-between gap-2 text-start data-[placeholder]:text-muted-foreground', controlBorder(f.invalid), className)}
      >
        <span className="min-w-0 flex-1 truncate">
          <RS.Value placeholder={placeholder} />
        </span>
        <RS.Icon>
          <ChevronDown className="size-5 text-muted-foreground" aria-hidden="true" />
        </RS.Icon>
      </RS.Trigger>
      <RS.Portal>
        <RS.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg animate-pop-in"
        >
          <RS.Viewport className="p-1">
            {options.map((o) => (
              <RS.Item
                key={o.value}
                value={o.value}
                disabled={o.disabled}
                className="relative flex min-h-touch cursor-pointer select-none items-center rounded-sm py-2 ps-9 pe-3 text-base outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-primary-soft data-[state=checked]:font-semibold"
              >
                <span className="absolute start-2 inline-flex size-5 items-center justify-center">
                  <RS.ItemIndicator>
                    <Check className="size-4 text-primary" aria-hidden="true" />
                  </RS.ItemIndicator>
                </span>
                <RS.ItemText>{o.label}</RS.ItemText>
              </RS.Item>
            ))}
          </RS.Viewport>
        </RS.Content>
      </RS.Portal>
    </RS.Root>
  );
}
