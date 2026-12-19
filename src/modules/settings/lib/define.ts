import type { z } from 'zod';
import type { SettingDef, SettingKind, SettingOption } from '@/lib/registry-types';
import { itemMessageBase } from './registry';

interface Opts {
  options?: readonly string[];
  /** Message-key tail for options; defaults to `<item>.options.<value>`. */
  scope?: SettingDef['scope'];
  noDescription?: boolean;
}

/** Builds a SettingDef with the message keys derived from the key, so a def is one line. */
export function defineSetting(key: string, group: string, kind: SettingKind, schema: z.ZodType, defaultValue: unknown, order: number, opts: Opts = {}): SettingDef {
  const base = itemMessageBase(key);
  const options: SettingOption[] | undefined = opts.options?.map((value) => ({ value, labelKey: `${base}.options.${value}` }));
  return {
    key, group, kind, schema, default: defaultValue, order,
    labelKey: `${base}.label`,
    ...(opts.noDescription ? {} : { descriptionKey: `${base}.description` }),
    ...(options ? { options } : {}),
    scope: opts.scope ?? 'global',
  };
}
