import { z } from 'zod';
import { printLocaleSchema } from '@/modules/print/lib/schemas';
import { createBatchSchema, issueSchema, outputSchema, reverseSchema, statusChangeSchema, updateBatchSchema } from './schema';
import { BATCH_STATUSES } from './types';

const id = z.uuid();
const empty = (v: unknown) => (v === '' ? undefined : v);
const optionalText = (max: number) => z.preprocess(empty, z.string().trim().max(max).optional());
const optionalId = z.preprocess(empty, id.optional());
const day = z.preprocess(empty, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional());
const flag = z.preprocess((v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' || v === '' ? false : v), z.boolean().default(false));

export const idParams = z.object({ id });

/** `status=draft&status=on_hold` and `status=draft,on_hold` both work. */
const statusList = z.preprocess((v) => {
  if (v === undefined || v === '') return undefined;
  const parts = (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}, z.array(z.enum(BATCH_STATUSES)).max(BATCH_STATUSES.length).optional());

/** GET /api/batches?search&status&productItemId&from&to&sort&dir&page&pageSize */
export const listQuery = z.object({
  search: optionalText(100),
  status: statusList,
  productItemId: optionalId,
  from: day,
  to: day,
  sort: z.enum(['production_date', 'batch_no', 'created_at']).default('production_date'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
export type ListQuery = z.infer<typeof listQuery>;

export const createBody = createBatchSchema;
export const updateBody = updateBatchSchema;
export const statusBody = statusChangeSchema;
/** The batch id comes from the URL. */
export const issueBody = issueSchema.omit({ batchId: true });
export const outputBody = outputSchema.omit({ batchId: true });
export const reverseBody = reverseSchema;

/** GET /api/batches/[id]/labels?format=pdf|zpl&batch=1&bundles=all|<id>,<id>&locale&disposition */
export const labelsQuery = z.object({
  format: z.enum(['pdf', 'zpl']).default('pdf'),
  batch: flag,
  bundles: z.preprocess(empty, z.string().trim().max(40 * 200).optional()),
  locale: printLocaleSchema.optional(),
  disposition: z.enum(['inline', 'attachment']).optional(),
});
export type LabelsQuery = z.infer<typeof labelsQuery>;

/** `all`, or a comma separated list of bundle ids (max 200). Returns undefined when nothing is selected. */
export function parseBundleSelection(raw: string | undefined): 'all' | string[] | undefined {
  if (!raw) return undefined;
  if (raw === 'all') return 'all';
  const ids = [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))];
  if (ids.length === 0) return undefined;
  if (ids.length > 200 || !ids.every((x) => id.safeParse(x).success)) throw new RangeError('bundle_selection_invalid');
  return ids;
}

export const printedBody = z.object({ batch: z.boolean().default(false), bundleIds: z.array(id).max(500).default([]) })
  .refine((v) => v.batch || v.bundleIds.length > 0, { message: 'nothing_to_print' });

export const scanQuery = z.object({ code: z.string().trim().min(1).max(120) });

/** GET /api/batches/trace/lot?lotId=... or ?lotNo=... (exactly one). */
export const lotTraceQuery = z.object({ lotId: optionalId, lotNo: optionalText(60) })
  .refine((v) => Boolean(v.lotId) !== Boolean(v.lotNo), { message: 'lot_reference_required' });

export const reverseParams = z.object({ id });
