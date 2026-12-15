import { date, index, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/0700_batches.sql. Constraints and triggers live in the SQL. */
const qty = (name: string) => numeric(name, { precision: 18, scale: 3 });
const at = (name: string) => timestamp(name, { withTimezone: true });

export const productionBatches = pgTable('production_batches', {
  id: uuid('id').primaryKey(),
  batchNo: text('batch_no').notNull().unique(),
  productItemId: uuid('product_item_id').notNull(),
  status: text('status').notNull().default('draft'),
  heatNumber: text('heat_number'),
  rollingBatchRef: text('rolling_batch_ref'),
  shiftKey: text('shift_key'),
  line: text('line'),
  productionDate: date('production_date').notNull(),
  plannedQty: qty('planned_qty'),
  producedQtyBase: qty('produced_qty_base').notNull().default('0'),
  pieces: integer('pieces').notNull().default(0),
  customFields: jsonb('custom_fields').$type<Record<string, string>>().notNull().default({}),
  notes: text('notes'),
  labelsPrinted: integer('labels_printed').notNull().default(0),
  startedAt: at('started_at'),
  completedAt: at('completed_at'),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
  clientMutationId: uuid('client_mutation_id').unique(),
}, (t) => [index('production_batches_status').on(t.status, t.productionDate)]);

export const batchConsumptions = pgTable('batch_consumptions', {
  id: uuid('id').primaryKey(),
  batchId: uuid('batch_id').notNull(),
  lotId: uuid('lot_id').notNull(),
  itemId: uuid('item_id').notNull(),
  stockMovementId: uuid('stock_movement_id').notNull().unique(),
  qtyBase: qty('qty_base').notNull(),
  qtyKg: qty('qty_kg'),
  sourceType: text('source_type'),
  sourceId: text('source_id'),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
  reversedAt: at('reversed_at'),
  reversalMovementId: uuid('reversal_movement_id'),
  reverseReason: text('reverse_reason'),
  reversedBy: uuid('reversed_by'),
}, (t) => [index('batch_consumptions_batch').on(t.batchId, t.createdAt), index('batch_consumptions_lot').on(t.lotId)]);

export const batchOutputs = pgTable('batch_outputs', {
  id: uuid('id').primaryKey(),
  batchId: uuid('batch_id').notNull(),
  stockMovementId: uuid('stock_movement_id').notNull().unique(),
  qtyBase: qty('qty_base').notNull(),
  weightKg: qty('weight_kg').notNull(),
  pieces: integer('pieces').notNull(),
  outputDate: date('output_date').notNull(),
  shiftKey: text('shift_key'),
  notes: text('notes'),
  recordedBy: uuid('recorded_by'),
  recordedAt: at('recorded_at').notNull(),
  reversedAt: at('reversed_at'),
  reversalMovementId: uuid('reversal_movement_id'),
  reverseReason: text('reverse_reason'),
  reversedBy: uuid('reversed_by'),
  clientMutationId: uuid('client_mutation_id').unique(),
}, (t) => [index('batch_outputs_batch').on(t.batchId, t.recordedAt)]);

export const batchBundles = pgTable('batch_bundles', {
  id: uuid('id').primaryKey(),
  bundleNo: text('bundle_no').notNull().unique(),
  batchId: uuid('batch_id').notNull(),
  outputId: uuid('output_id').notNull(),
  pieces: integer('pieces').notNull(),
  weightKg: qty('weight_kg').notNull(),
  lengthM: numeric('length_m', { precision: 8, scale: 3 }),
  labelPrintedCount: integer('label_printed_count').notNull().default(0),
  voidedAt: at('voided_at'),
  voidReason: text('void_reason'),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
}, (t) => [index('batch_bundles_batch').on(t.batchId, t.bundleNo)]);

export const batchStatusEvents = pgTable('batch_status_events', {
  id: uuid('id').primaryKey(),
  batchId: uuid('batch_id').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  reason: text('reason'),
  ref: text('ref'),
  source: text('source').notNull(),
  actorUserId: uuid('actor_user_id'),
  actorLabel: text('actor_label').notNull(),
  at: at('at').notNull(),
}, (t) => [index('batch_status_events_batch').on(t.batchId, t.at, t.id)]);

