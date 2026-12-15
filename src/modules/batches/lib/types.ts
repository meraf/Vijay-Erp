import type { Actor } from '@/modules/inventory/lib/types';
import type { Names } from '@/modules/masterdata/lib/names';

export type { Actor, Names };

export const BATCH_STATUSES = ['draft', 'in_production', 'awaiting_qc', 'on_hold', 'released', 'partially_dispatched', 'dispatched', 'rejected'] as const;
export type BatchStatus = (typeof BATCH_STATUSES)[number];

/** Finished product of these batches may leave the plant. */
export const DISPATCHABLE_STATUSES: readonly BatchStatus[] = ['released', 'partially_dispatched'];
/** Material may be issued into the batch. */
export const ISSUE_STATUSES: readonly BatchStatus[] = ['draft', 'in_production'];
/** Output may be recorded. */
export const OUTPUT_STATUSES: readonly BatchStatus[] = ['in_production'];
/** Issues and outputs may still be corrected by reversal (nothing has been shipped). */
export const CORRECTABLE_STATUSES: readonly BatchStatus[] = ['draft', 'in_production', 'awaiting_qc', 'on_hold'];
/** Item types that may be issued into a batch. */
export const ISSUABLE_ITEM_TYPES = ['raw_material', 'scrap', 'consumable'] as const;

/** `stock_movements.source_type` of movements posted by this module. */
export const BATCH_SOURCE = 'production_batch';
export const STATUS_OVERRIDE_PERMISSION = 'batches.status_override';
export const MAX_BUNDLES_PER_OUTPUT = 500;

export type ShiftDef = { key: string; names: Names; start: string; end: string };
export type CustomFieldType = 'text' | 'number' | 'date';
export interface CustomFieldDef { key: string; type: CustomFieldType; names: Names; required: boolean }

/** Thrown for every business-rule failure. `code` is translated client-side as `batches.errors.<code>`. */
export class BatchError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'BatchError';
  }
}

export interface BatchRow {
  id: string;
  batchNo: string;
  productItemId: string;
  status: BatchStatus;
  heatNumber: string | null;
  rollingBatchRef: string | null;
  shiftKey: string | null;
  line: string | null;
  productionDate: string;
  plannedQty: string | null;
  producedQtyBase: string;
  pieces: number;
  customFields: Record<string, string>;
  notes: string | null;
  labelsPrinted: number;
  startedAt: Date | null;
  completedAt: Date | null;
  createdBy: string | null;
  createdAt: Date;
}
export interface BatchWithProduct extends BatchRow {
  product: { id: string; code: string; names: Names; baseUnit: string; grade: string | null; diameterMm: string | null; standardLengthM: string | null };
}
export interface BundleRow { id: string; bundleNo: string; batchId: string; outputId: string; pieces: number; weightKg: string; lengthM: string | null; labelPrintedCount: number; voidedAt: Date | null; createdAt: Date }
export interface OutputRow {
  id: string; batchId: string; stockMovementId: string; qtyBase: string; weightKg: string; pieces: number; outputDate: string; shiftKey: string | null;
  notes: string | null; recordedAt: Date; reversedAt: Date | null; reverseReason: string | null;
}
export interface ConsumptionRow {
  id: string; batchId: string; lotId: string; itemId: string; stockMovementId: string; qtyBase: string; qtyKg: string | null;
  sourceType: string | null; sourceId: string | null; createdAt: Date; reversedAt: Date | null; reverseReason: string | null;
}
export interface StatusEventRow { id: string; batchId: string; fromStatus: BatchStatus | null; toStatus: BatchStatus; reason: string | null; ref: string | null; source: 'user' | 'system'; actorUserId: string | null; actorLabel: string; at: Date }
