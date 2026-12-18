'use client';

import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { FieldContext } from './field-context';

export interface FormFieldProps {
  label: ReactNode;
  hint?: ReactNode;
  /**
   * An i18n error code. A code with a dot is a full message key ('ui.validation.required'); a bare code
   * ('conflict') is looked up under 'errors'. Unknown codes fall back to 'errors.validation_failed'.
   */
  error?: string | null;
  errorParams?: Record<string, string | number>;
  required?: boolean;
  /** Show "(optional)" next to the label of a field that is not required. Default false. */
  showOptional?: boolean;
  className?: string;
  children: ReactNode;
}

export function FormField({ label, hint, error, errorParams, required = false, showOptional = false, className, children }: FormFieldProps) {
  const id = useId();
  const t = useTranslations();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const key = error ? (error.includes('.') ? error : `errors.${error}`) : null;
  const message = key ? (t.has(key as never) ? t(key as never, errorParams as never) : t('errors.validation_failed')) : null;
  const describedBy = [hint ? hintId : null, message ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(message), required }}>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <label htmlFor={id} className="text-sm font-semibold leading-snug text-foreground">
          {label}
          {required ? (
            <span className="ms-1 text-danger" aria-hidden="true">
              *
            </span>
          ) : showOptional ? (
            <span className="ms-2 text-xs font-normal text-muted-foreground">({t('ui.field.optional')})</span>
          ) : null}
        </label>
        {children}
        {hint ? (
          <p id={hintId} className="text-sm text-muted-foreground">
            {hint}
          </p>
        ) : null}
        {message ? (
          <p id={errorId} role="alert" className="text-sm font-medium text-danger">
            {message}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
