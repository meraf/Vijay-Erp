import { z } from 'zod';
import { COMPARISONS, DECISIONS, MAX_SAMPLES, PARAM_GROUPS, VALUE_TYPES } from './types';

const uuid = z.string().uuid();
export const namesSchema = z.object({
  en: z.string().trim().min(1).max(120),
  hi: z.string().trim().max(120).optional(),
  am: z.string().trim().max(120).optional(),
  om: z.string().trim().max(120).optional(),
});
const decimalText = z.string().trim().regex(/^-?\d{1,12}(\.\d{1,6})?$/);
const optionalDecimal = decimalText.nullish();

export const parameterInputSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  names: namesSchema,
  group: z.enum(PARAM_GROUPS),
  valueType: z.enum(VALUE_TYPES),
  unit: z.string().trim().max(20).nullish(),
  decimals: z.number().int().min(0).max(6).default(2),
  formula: z.string().trim().max(500).nullish(),
});
export const parameterUpdateSchema = parameterInputSchema.omit({ key: true, valueType: true }).partial();

export const templateLineSchema = z.object({
  parameterId: uuid,
  comparison: z.enum(COMPARISONS),
  limitMin: optionalDecimal,
  limitMax: optionalDecimal,
  expectedText: z.string().trim().max(120).nullish(),
});
export const templateInputSchema = z.object({
  names: namesSchema,
  itemId: uuid.nullish(),
  categoryId: uuid.nullish(),
  standardText: z.string().trim().min(1).max(500),
  lines: z.array(templateLineSchema).min(1).max(60),
});
export const templateVersionSchema = z.object({
  names: namesSchema.optional(),
  active: z.boolean().optional(),
  standardText: z.string().trim().min(1).max(500),
  lines: z.array(templateLineSchema).min(1).max(60),
});
export const exampleTargetSchema = z.object({ itemId: uuid.nullish(), categoryId: uuid.nullish() })
  .refine((v) => Number(Boolean(v.itemId)) + Number(Boolean(v.categoryId)) === 1, { message: 'one_target' });

export const sampleSchema = z.object({
  sampleNo: z.number().int().min(1).max(MAX_SAMPLES),
  values: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.string().max(60)),
});
export const createInspectionSchema = z.object({
  id: uuid.optional(),
  batchId: uuid,
  templateId: uuid.optional(),
  sampleRefs: z.string().trim().max(200).nullish(),
  samples: z.array(sampleSchema).max(MAX_SAMPLES).default([]),
});
export const saveValuesSchema = z.object({
  sampleRefs: z.string().trim().max(200).nullish(),
  samples: z.array(sampleSchema).min(1).max(MAX_SAMPLES),
});
export const decideSchema = z.object({ decision: z.enum(DECISIONS), reason: z.string().trim().min(3).max(500) });
export const approveSchema = z.object({ note: z.string().trim().max(500).nullish() });
