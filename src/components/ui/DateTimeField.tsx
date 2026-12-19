'use client';

import { X } from 'lucide-react';
import { useTimeZone, useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { isoToLocalInput, localInputToIso } from './datetime-logic';
import { Button } from './Button';
import { useFieldProps } from './field-context';
import { IconButton } from './IconButton';
import { controlBase, controlBorder } from './styles';

export interface DateTimeFieldProps {
  /** UTC instant as an ISO string (for example 2026-12-19T06:30:00.000Z), or null when empty. */
  value: string | null;
  /** Receives a UTC ISO string, or null when cleared. */
  onChange: (value: string | null) => void;
  /** ISO string or 'now'. */
  min?: string;
  max?: string;
  /** Plant time zone the person sees and types in. Defaults to the app's time zone. */
  timeZone?: string;
  /** Show the "Time zone: ..." line under the field (default true). */
  showZone?: boolean;
  /** Add a "Now" button that fills in the current time. */
  showNow?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  clearable?: boolean;
  id?: string;
  name?: string;
  className?: string;
  'aria-describedby'?: string;
}

/** Date and time in the plant's time zone; the stored value is always UTC ISO. */
export function DateTimeField({ value, onChange, min, max, timeZone, showZone = true, showNow = false, disabled, invalid, required, clearable, id, name, className, ...rest }: DateTimeFieldProps) {
  const t = useTranslations('ui');
  const appZone = useTimeZone() ?? 'UTC';
  const zone = timeZone ?? appZone;
  const f = useFieldProps({ id, invalid, required, 'aria-describedby': rest['aria-describedby'] });
  const bound = (v?: string) => (v === 'now' ? isoToLocalInput(new Date().toISOString(), zone) : v ? isoToLocalInput(v, zone) : '') || undefined;
  const showClear = (clearable ?? !f.required) && Boolean(value) && !disabled;
  const zoneId = `${f.id}-zone`;
  const describedBy = [f['aria-describedby'], showZone ? zoneId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center gap-1">
        <input
          type="datetime-local"
          id={f.id}
          name={name}
          value={isoToLocalInput(value, zone)}
          min={bound(min)}
          max={bound(max)}
          disabled={disabled}
          required={f.required || undefined}
          aria-invalid={f['aria-invalid']}
          aria-required={f['aria-required']}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value ? localInputToIso(e.target.value, zone) : null)}
          className={cn(controlBase, controlBorder(f.invalid), 'min-w-0 flex-1')}
        />
        {showNow && !disabled ? (
          <Button variant="outline" onClick={() => onChange(new Date(Math.floor(Date.now() / 60000) * 60000).toISOString())}>
            {t('datetime.now')}
          </Button>
        ) : null}
        {showClear ? <IconButton label={t('datetime.clear')} icon={<X className="size-5" />} onClick={() => onChange(null)} /> : null}
      </div>
      {showZone ? (
        <p id={zoneId} className="text-sm text-muted-foreground">
          {t('datetime.zone', { zone })}
        </p>
      ) : null}
    </div>
  );
}
