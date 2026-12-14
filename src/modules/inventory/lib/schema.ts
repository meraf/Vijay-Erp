import { z } from 'zod';

/** A decimal with at most 3 places, as a string. Shared by forms and the server. */
export const quantityString = z.string().trim().regex(/^\d{1,15}(\.\d{1,3})?$/);
const id = z.uuid();
const text = (max: number) => z.string().trim().max(max);

export const postMovementSchema = z.object({
  id: id.optional(),
  kind: z.enum(['receipt', 'issue_production', 'production_output', 'dispatch', 'adjustment_in', 'adjustment_out', 'count_adjustment']),
  direction: z.union([z.literal(1), z.literal(-1)]).optional(),
  itemId: id,
  quantity: quantityString,
  unit: text(16).min(1).optional(),
  partyId: id.nullish(),
  supplierLotNo: text(64).nullish(),
  lotPicks: z.array(z.object({ lotId: id, quantity: quantityString })).max(200).optional(),
  batchId: id.nullish(),
  sourceType: text(64).nullish(),
  sourceId: text(128).nullish(),
  reasonCodeId: id.nullish(),
  notes: text(2000).nullish(),
  attachments: z.array(id).max(20).optional(),
  weighbridgeOverrideReason: text(500).nullish(),
});
export type PostMovementValues = z.infer<typeof postMovementSchema>;

export const reverseSchema = z.object({ reason: text(500).min(3), reasonCodeId: id.nullish() });
export const countCreateSchema = z.object({ id: id.optional(), itemIds: z.array(id).max(5000).optional(), blind: z.boolean().default(false), note: text(500).nullish() });
export const countEntriesSchema = z.array(z.object({ lineId: id, countedQty: quantityString, note: text(500).nullish() })).min(1).max(5000);
