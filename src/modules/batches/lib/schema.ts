import { z } from 'zod';
import { quantityString } from '@/modules/inventory/lib/schema';
import { SHIFT_KEY } from './shifts';
import { FIELD_KEY } from './custom-fields';
import { LABEL_MAX_MM, LABEL_MIN_MM } from './label';

const id = z.uuid();
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullish().transform((v) => (v ? v : null));
const names = z.object({ en: text(120).min(1), hi: text(120).optional(), am: text(120).optional(), om: text(120).optional() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createBatchSchema = z.object({
  id: id.optional(),
  productItemId: id,
  plannedQty: quantityString.nullish().transform((v) => v ?? null),
  heatNumber: optionalText(40),
  rollingBatchRef: optionalText(40),
  shiftKey: z.string().regex(SHIFT_KEY).nullish().transform((v) => v ?? null),
  line: optionalText(40),
  notes: optionalText(1000),
  customFields: z.record(z.string(), z.union([z.string(), z.number()])).default({}),
});
export type CreateBatchValues = z.infer<typeof createBatchSchema>;

export const updateBatchSchema = z.object({
  heatNumber: optionalText(40).optional(),
  rollingBatchRef: optionalText(40).optional(),
  line: optionalText(40).optional(),
  notes: optionalText(1000).optional(),
  customFields: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export const statusChangeSchema = z.object({ to: z.enum(['draft', 'in_production', 'awaiting_qc', 'on_hold', 'released', 'partially_dispatched', 'dispatched', 'rejected']), reason: optionalText(500) });

const lotPicks = z.array(z.object({ lotId: id, quantity: quantityString })).max(200).optional();
export const issueSchema = z.object({
  batchId: id,
  lines: z.array(z.object({ itemId: id, quantity: quantityString, unit: text(16).min(1).optional(), lotPicks, notes: optionalText(500) })).min(1).max(50),
});
export type IssueValues = z.infer<typeof issueSchema>;

const length = z.string().trim().regex(/^\d{1,4}(\.\d{1,3})?$/);
export const bundlePlanSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('generate'), count: z.number().int().min(1).max(500), piecesPerBundle: z.number().int().min(1).max(100000), lengthM: length.nullish() }),
  z.object({ mode: z.literal('manual'), bundles: z.array(z.object({ pieces: z.number().int().min(1).max(100000), weightKg: quantityString.nullish(), lengthM: length.nullish() })).min(1).max(500) }),
]);
export const outputSchema = z.object({
  batchId: id,
  quantity: quantityString,
  unit: text(16).min(1).default('kg'),
  pieces: z.number().int().min(1).max(10_000_000),
  bundles: bundlePlanSchema.optional(),
  completeBatch: z.boolean().default(true),
  notes: optionalText(500),
});
export type OutputValues = z.infer<typeof outputSchema>;

export const reverseSchema = z.object({ reason: text(500).min(3) });

const shift = z.object({ key: z.string().regex(SHIFT_KEY), names, start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) });
const field = z.object({ key: z.string().regex(FIELD_KEY), type: z.enum(['text', 'number', 'date']), names, required: z.boolean().default(false) });
export const batchSettingsSchema = z.object({
  shifts: z.array(shift).min(1).max(8),
  label: z.object({ widthMm: z.number().min(LABEL_MIN_MM).max(LABEL_MAX_MM), heightMm: z.number().min(LABEL_MIN_MM).max(LABEL_MAX_MM) }),
  customFields: z.record(id, z.array(field).max(12)),
  allowManualLots: z.boolean(),
  requireConsumptionBeforeOutput: z.boolean(),
});
export type BatchSettingsValues = z.infer<typeof batchSettingsSchema>;

export const listFiltersSchema = z.object({
  status: z.array(z.enum(['draft', 'in_production', 'awaiting_qc', 'on_hold', 'released', 'partially_dispatched', 'dispatched', 'rejected'])).optional(),
  productItemId: id.optional(),
  search: text(100).optional(),
  from: day.optional(),
  to: day.optional(),
});
