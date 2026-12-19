import { z } from 'zod';
import { ITEM_TYPES, PARTY_TYPES, DIMENSIONS, type RuleError } from './types';

/** Messages of these schemas are error codes (`masterdata.errors.<code>`). */
const text = (max: number) => z.string().trim().max(max, 'field_too_long');
const required = (max: number) => z.string().trim().min(1, 'field_required').max(max, 'field_too_long');
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), text(max).nullable()).optional();

const asText = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : v);
/** Positive (or zero) decimal text with at most `scale` decimals and 12 integer digits. */
export const decimalText = (scale: number, allowZero = false) =>
  z.preprocess((v) => (typeof asText(v) === 'string' && (asText(v) as string).trim() === '' ? null : asText(v)),
    z.string().trim().regex(new RegExp(`^\\d{1,12}(\\.\\d{1,${scale}})?$`), 'invalid_number')
      .refine((s) => (allowZero ? true : Number(s) > 0), 'invalid_number').nullable()).optional();

export const namesSchema = z.object({
  en: required(200),
  hi: optionalText(200),
  am: optionalText(200),
  om: optionalText(200),
}).transform((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => typeof v === 'string' && v !== '')) as { en: string; hi?: string; am?: string; om?: string });

export const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,39}$/;
const code = z.string().trim().min(1, 'field_required').regex(CODE_PATTERN, 'invalid_code').transform((s) => s.toUpperCase());
const unitCode = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{0,15}$/, 'invalid_code');
const uuidOrNull = z.preprocess((v) => (v === '' ? null : v), z.string().uuid('invalid_value').nullable()).optional();

const bundlePieces = z.preprocess((v) => (v === '' ? null : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v),
  z.number('invalid_number').int('invalid_number').min(1, 'invalid_number').max(100000, 'invalid_number').nullable()).optional();

const itemShape = {
  code,
  names: namesSchema,
  type: z.enum(ITEM_TYPES, 'invalid_value'),
  categoryId: uuidOrNull,
  baseUnit: unitCode,
  allowedUnits: z.array(unitCode).max(20, 'invalid_value').optional(),
  minStock: decimalText(3, true),
  batchTracked: z.boolean('invalid_value').optional(),
  notes: optionalText(2000),
  grade: optionalText(40),
  scrapGrade: optionalText(40),
  diameterMm: decimalText(3),
  kgPerMetre: decimalText(6),
  kgPerPiece: decimalText(6),
  standardLengthM: decimalText(3),
  bundlePieces,
};
export const itemCreateSchema = z.object(itemShape).strict();
export const itemPatchSchema = z.object(itemShape).partial().strict().refine((v) => Object.keys(v).length > 0, 'nothing_to_change');
export type ItemInput = z.output<typeof itemCreateSchema>;
export type ItemPatch = z.output<typeof itemPatchSchema>;

const phone = z.string().trim().regex(/^\+?[0-9][0-9()\-\s]{4,29}$/, 'invalid_phone');
const taxId = z.object({ label: required(40), value: required(60) }).strict();
const partyShape = {
  code,
  type: z.enum(PARTY_TYPES, 'invalid_value'),
  names: namesSchema,
  contactPerson: optionalText(120),
  phones: z.array(phone).max(10, 'invalid_value').optional(),
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(200, 'field_too_long').email('invalid_email').nullable()).optional(),
  address: optionalText(500),
  taxIds: z.array(taxId).max(10, 'invalid_value').optional(),
  notes: optionalText(2000),
};
export const partyCreateSchema = z.object(partyShape).strict();
export const partyPatchSchema = z.object(partyShape).partial().strict().refine((v) => Object.keys(v).length > 0, 'nothing_to_change');
export type PartyInput = z.output<typeof partyCreateSchema>;
export type PartyPatch = z.output<typeof partyPatchSchema>;

export const categorySchema = z.object({ names: namesSchema }).strict();
export const categoryPatchSchema = z.object({ names: namesSchema }).strict();

export const unitCreateSchema = z.object({
  code: unitCode,
  names: namesSchema,
  dimension: z.enum(DIMENSIONS, 'invalid_value'),
  /** How many base units (kg, pcs or m) one of this unit is. */
  factor: z.preprocess(asText, z.string().trim().regex(/^\d{1,12}(\.\d{1,12})?$/, 'invalid_number').refine((s) => Number(s) > 0, 'invalid_number')),
}).strict();
export const unitPatchSchema = z.object({
  names: namesSchema.optional(),
  factor: z.preprocess(asText, z.string().trim().regex(/^\d{1,12}(\.\d{1,12})?$/, 'invalid_number').refine((s) => Number(s) > 0, 'invalid_number')).optional(),
}).strict().refine((v) => v.names !== undefined || v.factor !== undefined, 'nothing_to_change');

export const activeBody = z.object({ active: z.boolean() }).strict();
export const idParams = z.object({ id: z.string().uuid() });
export const unitParams = z.object({ code: unitCode });

const page = { page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(200).default(50) };
const activeFilter = z.enum(['active', 'inactive', 'all']).default('all');
const dir = z.enum(['asc', 'desc']).default('asc');
export const itemListQuery = z.object({
  q: z.string().trim().max(100).optional(), type: z.enum(ITEM_TYPES).optional(), categoryId: z.string().uuid().optional(),
  status: activeFilter, sort: z.enum(['code', 'name', 'type', 'updated']).default('code'), dir, ...page,
});
export const partyListQuery = z.object({
  q: z.string().trim().max(100).optional(), type: z.enum(PARTY_TYPES).optional(),
  status: activeFilter, sort: z.enum(['code', 'name', 'type', 'updated']).default('code'), dir, ...page,
});
export const categoryListQuery = z.object({ status: activeFilter });
export type ItemListQuery = z.output<typeof itemListQuery>;
export type PartyListQuery = z.output<typeof partyListQuery>;

/** Turns zod issues of these schemas into field errors (`message` already is our code; anything else is `invalid_value`). */
export function issuesToErrors(error: z.ZodError): RuleError[] {
  return error.issues.slice(0, 30).map((i) => {
    const message = /^[a-z][a-z_]*$/.test(i.message) ? i.message : 'invalid_value';
    const field = i.path.length ? String(i.path[0]) : 'form';
    return { field, code: message };
  });
}
