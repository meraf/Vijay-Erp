'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { NumberField, Switch } from '@/components/ui';
import { cn } from '@/lib/cn';

/** Label width and height in millimetres. */
export function LabelSizeEditor({ value, onChange, disabled }: { value: { widthMm: number; heightMm: number }; onChange: (v: { widthMm: number; heightMm: number }) => void; disabled?: boolean }) {
  const t = useTranslations('settings.editors.label');
  const set = (part: 'widthMm' | 'heightMm') => (text: string) => onChange({ ...value, [part]: text === '' ? 0 : Number(text) });
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm font-medium">{t('width')}
        <NumberField value={String(value.widthMm || '')} onValueChange={set('widthMm')} decimals={0} unit="mm" disabled={disabled} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">{t('height')}
        <NumberField value={String(value.heightMm || '')} onValueChange={set('heightMm')} decimals={0} unit="mm" disabled={disabled} />
      </label>
    </div>
  );
}

const BLOCK_RULES = ['plateDisagree', 'plateChanged', 'implausible', 'netNotPositive', 'missingImage'] as const;
type BlockClose = Record<(typeof BLOCK_RULES)[number], boolean>;

/** Which findings stop a weighbridge ticket from being closed. */
export function BlockCloseEditor({ value, onChange, disabled }: { value: BlockClose; onChange: (v: BlockClose) => void; disabled?: boolean }) {
  const t = useTranslations('settings.editors.blockClose');
  return (
    <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card px-3">
      {BLOCK_RULES.map((rule) => (
        <Switch key={rule} label={t(rule)} checked={value[rule]} disabled={disabled} onCheckedChange={(on) => onChange({ ...value, [rule]: on })} />
      ))}
    </div>
  );
}

/** Advanced structured value (custom batch fields) as JSON. The text is applied once it parses. */
export function JsonEditor({ value, onChange, disabled, invalid }: { value: unknown; onChange: (v: unknown) => void; disabled?: boolean; invalid?: boolean }) {
  const t = useTranslations('settings.editors.json');
  const pretty = JSON.stringify(value, null, 2);
  const [text, setText] = useState(pretty);
  const [broken, setBroken] = useState(false);
  useEffect(() => { if (!broken) setText(pretty); }, [pretty, broken]);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        dir="ltr" spellCheck={false} rows={8} value={text} disabled={disabled} aria-invalid={invalid || broken}
        className={cn('min-h-32 w-full rounded-md border bg-card p-3 font-mono text-sm', broken || invalid ? 'border-danger' : 'border-input')}
        onChange={(e) => {
          setText(e.target.value);
          try { onChange(JSON.parse(e.target.value)); setBroken(false); } catch { setBroken(true); }
        }}
      />
      <p className={cn('text-sm', broken ? 'text-danger' : 'text-muted-foreground')}>{broken ? t('broken') : t('hint')}</p>
    </div>
  );
}
