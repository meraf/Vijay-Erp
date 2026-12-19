import { z } from 'zod';
import { isValidTemplate, renderNumber, type ResetPolicy } from './template';

/** The document number formats the plant can edit, in the order the editor lists them. */
export const NUMBER_FORMAT_KEYS = [
  'stock_movement', 'weighbridge_report', 'batch', 'bundle', 'qc_inspection',
  'certificate', 'employee', 'payroll_run', 'stock_count', 'stock_lot',
] as const;
export type NumberFormatKey = (typeof NUMBER_FORMAT_KEYS)[number];
export const isFormatKey = (key: string): key is NumberFormatKey => (NUMBER_FORMAT_KEYS as readonly string[]).includes(key);

export const RESET_POLICIES = ['never', 'yearly', 'monthly', 'daily'] as const;
export const TEMPLATE_TOKENS = ['{PREFIX}', '{YYYY}', '{YY}', '{MM}', '{DD}', '{SEQ:6}'] as const;
export const MAX_NUMBER_LENGTH = 32;

export interface NumberFormat { key: string; prefix: string; template: string; reset: ResetPolicy }
export interface NumberFormatRow extends NumberFormat { nextNumber: string; used: boolean }

export const numberFormatInput = z.object({
  prefix: z.string().trim().max(12),
  template: z.string().trim().min(1).max(60),
  reset: z.enum(RESET_POLICIES),
});
export type NumberFormatInput = z.infer<typeof numberFormatInput>;

export const formatParams = z.object({ key: z.string().refine(isFormatKey, 'unknown_format') });

/** Error codes (`numbering.errors.<code>`); null when the format is acceptable. */
export type FormatError = 'prefix_invalid' | 'template_chars_invalid' | 'template_unknown_token' | 'template_seq_required' | 'template_date_required' | 'template_too_long';

/** Renders with a sample time; deterministic, used for validation and the live preview. */
export function previewFormat(format: Pick<NumberFormat, 'prefix' | 'template'>, seq: number | bigint, at: Date, timeZone: string): string {
  return renderNumber(format.template, { seq, prefix: format.prefix, at, timeZone });
}

export function checkFormat(input: NumberFormatInput): FormatError | null {
  if (!/^[A-Za-z0-9-]*$/.test(input.prefix)) return 'prefix_invalid';
  const literals = input.template.replace(/\{[^}]*\}/g, '');
  if (!/^[A-Za-z0-9\-_/.]*$/.test(literals)) return 'template_chars_invalid';
  const tokens: string[] = input.template.match(/\{[^}]*\}/g) ?? [];
  if (tokens.some((t) => !/^\{(YYYY|YY|MM|DD|PREFIX|SEQ:[1-9])\}$/.test(t))) return 'template_unknown_token';
  if (tokens.filter((t) => t.startsWith('{SEQ:')).length !== 1) return 'template_seq_required';
  if (!isValidTemplate(input.template, input.reset)) return 'template_date_required';
  const longest = previewFormat({ prefix: input.prefix.toUpperCase(), template: input.template }, 999_999_999, new Date('2099-12-31T12:00:00Z'), 'UTC');
  return longest.length > MAX_NUMBER_LENGTH ? 'template_too_long' : null;
}

/** What the editor stores: prefix upper-case, template trimmed. */
export const normalizeFormat = (input: NumberFormatInput): NumberFormatInput => ({ ...input, prefix: input.prefix.toUpperCase(), template: input.template.trim() });

export const sameFormat = (a: NumberFormatInput, b: NumberFormatInput): boolean => a.prefix === b.prefix && a.template === b.template && a.reset === b.reset;
