'use client';

import { X } from 'lucide-react';
import { useTimeZone, useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';
import { IconButton } from './IconButton';
import { controlBase, controlBorder } from './styles';
import { isDateOnly, todayInZone } from './datetime-logic';

export interface DateFieldProps {
  /** Calendar date 'YYYY-MM-DD', or null when empty. */
  value: string | null;
  onChange: (value: string | null) => void;
  /** 'YYYY-MM-DD' or 'today' (today in the plant time zone). */
  min?: string;
  max?: string;
  /** Overrides the plant time zone used for 'today'. */
  timeZone?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  /** Show a clear button when there is a value (default true unless required). */
  clearable?: boolean;
  id?: string;
  name?: string;
  className?: string;
  'aria-describedby'?: string;
}

/** A calendar date with the device's own date picker. The value is a plain date, so no time zone can shift it. */
export function DateField({ value, onChange, min, max, timeZone, disabled, invalid, required, clearable, id, name, className, ...rest }: DateFieldProps) {
  const t = useTranslations('ui');
  const zone = useTimeZone() ?? 'UTC';
  const f = useFieldProps({ id, invalid, required, 'aria-describedby': rest['aria-describedby'] });
  const resolve = (v?: string) => (v === 'today' ? todayInZone(timeZone ?? zone) : v && isDateOnly(v) ? v : undefined);
  const showClear = (clearable ?? !f.required) && Boolean(value) && !disabled;

  return (
    <div className={cn('flex items-center gap-1', className)}>
      <input
        type="date"
        id={f.id}
        name={name}
        value={value && isDateOnly(value) ? value : ''}
        min={resolve(min)}
        max={resolve(max)}
        disabled={disabled}
        required={f.required || undefined}
        aria-invalid={f['aria-invalid']}
        aria-required={f['aria-required']}
        aria-describedby={f['aria-describedby']}
        onChange={(e) => onChange(e.target.value && isDateOnly(e.target.value) ? e.target.value : null)}
        className={cn(controlBase, controlBorder(f.invalid), 'min-w-0 flex-1')}
      />
      {showClear ? <IconButton label={t('date.clear')} icon={<X className="size-5" />} onClick={() => onChange(null)} /> : null}
    </div>
  );
}
