import { z } from 'zod';
import { ITEM_TYPES, MOVEMENT_KINDS } from './types';
import { postMovementSchema, quantityString } from './schema';

const id = z.uuid();
const optionalId = z.preprocess((v) => (v === '' ? undefined : v), id.optional());
const optionalText = (max: number) => z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(max).optional());
const isoDate = z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().refine((s) => !Number.isNaN(Date.parse(s)), 'invalid_date').optional());
const flag = z.preprocess((v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' || v === '' ? false : v), z.boolean().default(false));

const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
};
export const idParams = z.object({ id });

// ---- reads ----
export const stockQuery = z.object({
  q: optionalText(100),
  type: z.preprocess((v) => (v === '' ? undefined : v), z.enum(ITEM_TYPES).optional()),
  level: z.enum(['all', 'ok', 'low', 'out', 'attention']).default('all'),
  sort: z.enum(['code', 'name', 'onHand', 'level']).default('code'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  ...paging,
});
export type StockQuery = z.infer<typeof stockQuery>;

export const ledgerQuery = z.object({ from: isoDate, to: isoDate, batchId: optionalId, ...paging });
export type LedgerQuery = z.infer<typeof ledgerQuery>;

export const movementsQuery = z.object({
  q: optionalText(100),
  kind: z.preprocess((v) => (v === '' ? undefined : v), z.enum(MOVEMENT_KINDS).optional()),
  itemId: optionalId,
  partyId: optionalId,
  batchId: optionalId,
  lotId: optionalId,
  from: isoDate,
  to: isoDate,
  sourceType: optionalText(64),
  sourceId: optionalText(128),
  dir: z.enum(['asc', 'desc']).default('desc'),
  ...paging,
});
export type MovementsQuery = z.infer<typeof movementsQuery>;

export const lotsQuery = z.object({ itemId: optionalId, batchId: optionalId, q: optionalText(100), onlyOpen: flag, ...paging });
export type LotsQuery = z.infer<typeof lotsQuery>;

export const countsQuery = z.object({ status: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['draft', 'counting', 'review', 'approved', 'cancelled']).optional()), ...paging });
export type CountsQuery = z.infer<typeof countsQuery>;

export const reasonsQuery = z.object({
  kind: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['receipt', 'adjustment_in', 'adjustment_out', 'count_adjustment', 'reversal']).optional()),
  includeInactive: flag,
});

// ---- writes: one schema per screen, built on the shared ledger schema ----
export const receiveSchema = postMovementSchema.extend({ kind: z.literal('receipt') });
export const dispatchSchema = postMovementSchema.extend({ kind: z.literal('dispatch') });
/** Adjustments must say why: a reason code and a written note. */
export const adjustSchema = postMovementSchema.extend({
  kind: z.enum(['adjustment_in', 'adjustment_out']),
  reasonCodeId: id,
  notes: z.string().trim().min(3).max(2000),
});

export const cancelCountSchema = z.object({ reason: z.string().trim().min(3).max(500) });

export const alertRuleSchema = z.object({
  itemId: id.nullish(),
  minLevel: quantityString.nullable(),
  notifyRoles: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,63}$/)).max(20).default([]),
  isActive: z.boolean().default(true),
});
export const alertRuleParams = z.object({ id });

const names = z.object({
  en: z.string().trim().min(1).max(200),
  hi: z.string().trim().max(200).optional(),
  am: z.string().trim().max(200).optional(),
  om: z.string().trim().max(200).optional(),
}).transform((n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v)) as { en: string; hi?: string; am?: string; om?: string });
const appliesTo = z.array(z.enum(['receipt', 'adjustment_in', 'adjustment_out', 'count_adjustment', 'reversal'])).min(1);
export const reasonCreateSchema = z.object({
  code: z.string().trim().regex(/^[a-z][a-z0-9_]{1,47}$/),
  names,
  appliesTo,
  sort: z.number().int().min(0).max(10000).default(100),
});
export const reasonPatchSchema = z.object({ names: names.optional(), appliesTo: appliesTo.optional(), sort: z.number().int().min(0).max(10000).optional(), isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'nothing_to_change');
