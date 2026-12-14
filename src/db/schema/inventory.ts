import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/0600_inventory.sql. Constraints and the immutability trigger live in the SQL. */
const NIL = sql`'00000000-0000-0000-0000-000000000000'::uuid`;
const qty = (name: string) => numeric(name, { precision: 18, scale: 3 });
const at = (name: string) => timestamp(name, { withTimezone: true });

export const stockReasonCodes = pgTable('stock_reason_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  names: jsonb('names').$type<Partial<Record<'en' | 'hi' | 'am' | 'om', string>>>().notNull(),
  appliesTo: text('applies_to').array().notNull(),
  sort: integer('sort').notNull().default(100),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const stockLots = pgTable('stock_lots', {
  id: uuid('id').primaryKey(),
  itemId: uuid('item_id').notNull(),
  lotNo: text('lot_no').notNull(),
  batchId: uuid('batch_id'),
  receiptMovementId: uuid('receipt_movement_id').notNull(),
  sourceType: text('source_type'),
  sourceId: text('source_id'),
  supplierId: uuid('supplier_id'),
  supplierLotNo: text('supplier_lot_no'),
  receivedAt: at('received_at').notNull(),
  qtyReceived: qty('qty_received').notNull(),
  qtyRemaining: qty('qty_remaining').notNull(),
  closed: boolean('closed').notNull().default(false),
  createdAt: at('created_at').notNull().defaultNow(),
}, (t) => [index('stock_lots_open').on(t.itemId, t.receivedAt, t.lotNo)]);

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey(),
  number: text('number').notNull().unique(),
  groupId: uuid('group_id').notNull(),
  occurredAt: at('occurred_at').notNull(),
  itemId: uuid('item_id').notNull(),
  kind: text('kind').notNull(),
  direction: smallint('direction').notNull(),
  qtyBase: qty('qty_base').notNull(),
  enteredQty: qty('entered_qty').notNull(),
  enteredUnit: text('entered_unit').notNull(),
  partyId: uuid('party_id'),
  supplierLotNo: text('supplier_lot_no'),
  lotId: uuid('lot_id'),
  batchId: uuid('batch_id'),
  sourceType: text('source_type'),
  sourceId: text('source_id'),
  reasonCodeId: uuid('reason_code_id'),
  notes: text('notes'),
  attachments: jsonb('attachments').$type<string[]>().notNull().default([]),
  reversalOf: uuid('reversal_of').unique(),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
  clientMutationId: uuid('client_mutation_id').unique(),
}, (t) => [index('stock_movements_item').on(t.itemId, t.occurredAt, t.id)]);

export const stockBalances = pgTable('stock_balances', {
  itemId: uuid('item_id').notNull(),
  batchId: uuid('batch_id'),
  batchKey: uuid('batch_key').generatedAlwaysAs(sql`COALESCE(batch_id, ${NIL})`).notNull(),
  qtyBase: qty('qty_base').notNull().default('0'),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.itemId, t.batchKey] })]);

export const stockCountSessions = pgTable('stock_count_sessions', {
  id: uuid('id').primaryKey(),
  number: text('number').notNull().unique(),
  status: text('status').notNull().default('draft'),
  blind: boolean('blind').notNull().default(false),
  scope: text('scope').notNull(),
  note: text('note'),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
  startedAt: at('started_at'),
  submittedAt: at('submitted_at'),
  approvedBy: uuid('approved_by'),
  approvedAt: at('approved_at'),
  cancelledAt: at('cancelled_at'),
  cancelReason: text('cancel_reason'),
  clientMutationId: uuid('client_mutation_id').unique(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const stockCountLines = pgTable('stock_count_lines', {
  id: uuid('id').primaryKey(),
  sessionId: uuid('session_id').notNull(),
  itemId: uuid('item_id').notNull(),
  batchId: uuid('batch_id'),
  batchKey: uuid('batch_key').generatedAlwaysAs(sql`COALESCE(batch_id, ${NIL})`).notNull(),
  snapshotQty: qty('snapshot_qty'),
  countedQty: qty('counted_qty'),
  variance: qty('variance'),
  note: text('note'),
  countedBy: uuid('counted_by'),
  countedAt: at('counted_at'),
  movementId: uuid('movement_id'),
});

export const stockAlertRules = pgTable('stock_alert_rules', {
  id: uuid('id').primaryKey(),
  itemId: uuid('item_id'),
  minLevel: qty('min_level'),
  notifyRoles: text('notify_roles').array().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedBy: uuid('updated_by'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const stockAlertState = pgTable('stock_alert_state', {
  itemId: uuid('item_id').primaryKey(),
  breached: boolean('breached').notNull().default(false),
  episodes: integer('episodes').notNull().default(0),
  since: at('since'),
});
