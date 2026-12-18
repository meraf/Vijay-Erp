'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';
import type { Names } from '@/modules/masterdata/lib/names';
import { useFieldProps } from './field-context';
import { controlBase, controlBorder } from './styles';

export const NAME_LOCALES = ['en', 'hi', 'am', 'om'] as const;
export type NameLocale = (typeof NAME_LOCALES)[number];

export interface TranslatableInputProps {
  /** The `names` jsonb of a master-data row. */
  value: Names;
  onChange: (value: Names) => void;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  className?: string;
}

/** Removes blank non-English entries and trims; English is always kept (validation decides whether it is empty). */
export function cleanNames(value: Names): Names {
  const out: Names = { en: (value.en ?? '').trim() };
  for (const l of NAME_LOCALES) {
    if (l === 'en') continue;
    const v = value[l]?.trim();
    if (v) out[l] = v;
  }
  return out;
}

/**
 * Four name inputs for the `names` jsonb {en,hi,am,om}. English is required, the others optional.
 * On phones one language is shown at a time behind tabs; from the sm breakpoint all four are stacked.
 */
export function TranslatableInput({ value, onChange, disabled, invalid, id, className }: TranslatableInputProps) {
  const t = useTranslations();
  const f = useFieldProps({ id, invalid });
  const base = useId();
  const [active, setActive] = useState<NameLocale>('en');
  const set = (l: NameLocale, text: string) => onChange({ ...value, [l]: text });

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div role="tablist" aria-label={t('ui.translatable.tabsLabel')} className="flex gap-1 rounded-lg bg-muted p-1 sm:hidden">
        {NAME_LOCALES.map((l) => {
          const filled = Boolean(value[l]?.trim());
          return (
            <button
              key={l}
              type="button"
              role="tab"
              id={`${base}-tab-${l}`}
              aria-selected={active === l}
              aria-controls={`${base}-panel-${l}`}
              onClick={() => setActive(l)}
              className={cn(
                'relative min-h-touch flex-1 rounded-md px-2 text-sm font-semibold leading-tight',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active === l ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              {t(`lang.names.${l}`)}
              {filled ? <span aria-hidden="true" className="absolute end-1.5 top-1.5 size-2 rounded-full bg-success" /> : null}
            </button>
          );
        })}
      </div>
      {NAME_LOCALES.map((l) => {
        const isEn = l === 'en';
        const inputId = isEn ? f.id : `${base}-${l}`;
        return (
          <div
            key={l}
            id={`${base}-panel-${l}`}
            role="tabpanel"
            aria-labelledby={`${base}-tab-${l}`}
            className={cn('flex-col gap-1', active === l ? 'flex' : 'hidden', 'sm:flex')}
          >
            <label htmlFor={inputId} className="text-sm font-medium text-muted-foreground">
              {t(`lang.names.${l}`)}
              {isEn ? (
                <span className="ms-1 text-danger" aria-hidden="true">
                  *
                </span>
              ) : null}
            </label>
            <input
              id={inputId}
              lang={l}
              dir="ltr"
              type="text"
              value={value[l] ?? ''}
              disabled={disabled}
              required={isEn || undefined}
              aria-required={isEn || undefined}
              aria-invalid={isEn ? f['aria-invalid'] : undefined}
              aria-describedby={isEn ? f['aria-describedby'] : undefined}
              onChange={(e) => set(l, e.target.value)}
              className={cn(controlBase, controlBorder(isEn && f.invalid))}
            />
          </div>
        );
      })}
    </div>
  );
}
