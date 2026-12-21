import { z } from 'zod';
import { printLocaleSchema } from '@/modules/print/lib/schemas';
import { DECISIONS, PARAM_GROUPS } from './types';

const id = z.string().uuid();
const empty = (v: unknown) => (v === '' ? undefined : v);
const text = (max: number) => z.preprocess(empty, z.string().trim().max(max).optional());
const optId = z.preprocess(empty, id.optional());
const flag = z.preprocess((v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' || v === '' ? false : v), z.boolean().optional());
const page = { limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).max(1_000_000).default(0) };

export const idParams = z.object({ id });
export const tokenParams = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{22}$/) });
export const parameterListQuery = z.object({ group: z.preprocess(empty, z.enum(PARAM_GROUPS).optional()), search: text(60) });
export const templateListQuery = z.object({ itemId: optId, categoryId: optId, activeOnly: flag });
export const activeBody = z.object({ active: z.boolean() });
export const inspectionListQuery = z.object({
  batchId: optId, search: text(60), status: z.preprocess(empty, z.enum(['entered', 'submitted', 'approved', 'rejected']).optional()),
  overall: z.preprocess(empty, z.enum(['pass', 'fail', 'pending']).optional()), ...page,
});
export const certificateListQuery = z.object({
  batchId: optId, inspectionId: optId, search: text(60), status: z.preprocess(empty, z.enum(['valid', 'superseded', 'revoked']).optional()), currentOnly: flag, ...page,
});
export const pdfQuery = z.object({ locale: z.preprocess(empty, printLocaleSchema.optional()), copies: z.preprocess(empty, z.coerce.number().int().min(1).max(2).optional()), paper: z.preprocess(empty, z.enum(['A4', 'LETTER']).optional()), disposition: z.preprocess(empty, z.enum(['inline', 'attachment']).optional()) });
export const qualitySettingsBody = z.object({ separationOfDuties: z.boolean() });
export { DECISIONS };
