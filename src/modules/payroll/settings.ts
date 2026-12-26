import { z } from 'zod';
import type { SettingDef, SettingKind } from '@/lib/registry-types';
import { defineSetting } from '@/modules/settings/lib/define';
import { bankTemplates, DEFAULT_BANK_TEMPLATES } from './lib/bank';
import { PERIOD_TYPES } from './lib/period';

export const PAYROLL_DEFAULTS = {
  rounding_mode: 'half_up', rounding_places: 2, hours_per_day: '8', period_type: 'monthly', currency_display: 'symbol', second_approver: false,
} as const;
export const BANK_TEMPLATES_KEY = 'payroll.bank_templates';
export const ROUNDING_MODES = ['half_up', 'up', 'down'] as const;
export const CURRENCY_DISPLAYS = ['symbol', 'code', 'none'] as const;

const def = (name: keyof typeof PAYROLL_DEFAULTS, kind: SettingKind, schema: z.ZodType, order: number, options?: readonly string[]): SettingDef =>
  defineSetting(`payroll.${name}`, 'payroll', kind, schema, PAYROLL_DEFAULTS[name], order, options ? { options } : {});

export const settings: SettingDef[] = [
  def('period_type', 'select', z.enum(PERIOD_TYPES), 10, PERIOD_TYPES),
  def('hours_per_day', 'text', z.string().regex(/^([1-9]|1\d|2[0-4])(\.\d{1,2})?$/), 20),
  def('rounding_mode', 'select', z.enum(ROUNDING_MODES), 30, ROUNDING_MODES),
  def('rounding_places', 'select', z.number().int().min(0).max(3), 40, ['0', '1', '2', '3']),
  def('currency_display', 'select', z.enum(CURRENCY_DISPLAYS), 50, CURRENCY_DISPLAYS),
  def('second_approver', 'boolean', z.boolean(), 60),
  defineSetting(BANK_TEMPLATES_KEY, 'payroll', 'json', bankTemplates, DEFAULT_BANK_TEMPLATES, 70),
];
