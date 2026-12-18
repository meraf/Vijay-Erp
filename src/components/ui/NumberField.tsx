'use client';

import { forwardRef, useState, type ClipboardEvent, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { finalizeDecimal, normalizeDecimalInput } from '@/lib/number-input';
import { useFieldProps } from './field-context';
import { controlBase, controlBorder } from './styles';

export interface NumberFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode' | 'min' | 'max'> {
  /** Canonical decimal string ('', '12', '12.5'). Never a float. */
  value: string;
  onValueChange: (value: string) => void;
  /** Maximum digits after the point. Default 3 (numeric(18,3)). */
  decimals?: number;
  allowNegative?: boolean;
  /** Unit shown after the input (kg, t, pcs). Units stay Latin. */
  unit?: string;
  invalid?: boolean;
  /** Called when typed or pasted text was refused because it has too many decimals. */
  onReject?: () => void;
}

export const NumberField = forwardRef<HTMLInputElement, NumberFieldProps>(function NumberField(
  { value, onValueChange, decimals = 3, allowNegative = false, unit, invalid, onReject, className, id, required, onBlur, onPaste, ...props },
  ref,
) {
  const f = useFieldProps({ id, invalid, required, 'aria-describedby': props['aria-describedby'] });
  const [rejected, setRejected] = useState(false);
  const opts = { decimals, allowNegative };

  const accept = (text: string) => {
    const result = normalizeDecimalInput(text, opts);
    if (result.overflow) {
      setRejected(true);
      onReject?.();
      return;
    }
    setRejected(false);
    onValueChange(result.value);
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    onPaste?.(event);
    if (event.defaultPrevented) return;
    const text = event.clipboardData.getData('text');
    if (!text) return;
    event.preventDefault();
    accept(text);
  };

  const showInvalid = f.invalid || rejected;
  return (
    <div className="relative flex w-full items-center">
      <input
        ref={ref}
        {...props}
        id={f.id}
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={value}
        required={f.required || undefined}
        aria-invalid={showInvalid || undefined}
        aria-required={f['aria-required']}
        aria-describedby={f['aria-describedby']}
        onChange={(e) => accept(e.target.value)}
        onPaste={handlePaste}
        onBlur={(e) => {
          const cleaned = finalizeDecimal(value);
          if (cleaned !== value) onValueChange(cleaned);
          setRejected(false);
          onBlur?.(e);
        }}
        className={cn(controlBase, 'text-end font-medium tabular-nums', controlBorder(showInvalid), unit ? 'pe-14' : '', className)}
        dir="ltr"
      />
      {unit ? (
        <span className="pointer-events-none absolute end-3 text-sm font-semibold text-muted-foreground" dir="ltr">
          {unit}
        </span>
      ) : null}
    </div>
  );
});
