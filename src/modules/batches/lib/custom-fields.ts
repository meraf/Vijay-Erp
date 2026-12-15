import type { CustomFieldDef } from './types';

export const FIELD_KEY = /^[a-z][a-z0-9_]{0,29}$/;
export const MAX_FIELDS_PER_PRODUCT = 12;
const NUMBER = /^-?\d{1,12}(\.\d{1,6})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export type FieldIssue = { key: string; code: 'required' | 'unknown_field' | 'invalid_number' | 'invalid_date' | 'too_long' };
export type FieldResult = { ok: true; values: Record<string, string> } | { ok: false; issues: FieldIssue[] };

/** Checks values against the admin-defined fields of a product. Values are kept as trimmed strings; empty optional values are dropped. */
export function validateCustomValues(defs: readonly CustomFieldDef[], input: Record<string, unknown> | null | undefined): FieldResult {
  const values: Record<string, string> = {};
  const issues: FieldIssue[] = [];
  const raw = input ?? {};
  for (const key of Object.keys(raw)) if (!defs.some((d) => d.key === key)) issues.push({ key, code: 'unknown_field' });
  for (const def of defs) {
    const given = raw[def.key];
    const text = given === undefined || given === null ? '' : String(given).trim();
    if (!text) {
      if (def.required) issues.push({ key: def.key, code: 'required' });
      continue;
    }
    if (def.type === 'number' && !NUMBER.test(text)) issues.push({ key: def.key, code: 'invalid_number' });
    else if (def.type === 'date' && !isRealDate(text)) issues.push({ key: def.key, code: 'invalid_date' });
    else if (def.type === 'text' && text.length > 200) issues.push({ key: def.key, code: 'too_long' });
    else values[def.key] = text;
  }
  return issues.length ? { ok: false, issues } : { ok: true, values };
}

export type DefsIssue = 'field_key_invalid' | 'field_key_duplicate' | 'field_name_required' | 'too_many_fields';
export function validateFieldDefs(defs: readonly CustomFieldDef[]): DefsIssue | null {
  if (defs.length > MAX_FIELDS_PER_PRODUCT) return 'too_many_fields';
  const keys = new Set<string>();
  for (const def of defs) {
    if (!FIELD_KEY.test(def.key)) return 'field_key_invalid';
    if (keys.has(def.key)) return 'field_key_duplicate';
    keys.add(def.key);
    if (!def.names.en?.trim()) return 'field_name_required';
  }
  return null;
}
