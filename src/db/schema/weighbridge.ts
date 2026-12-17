import { boolean, index, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/1100_weighbridge.sql. */
const at = (name: string) => timestamp(name, { withTimezone: true });

export const vehicles = pgTable('vehicles', {
  id: uuid('id').primaryKey(),
  plateNormalized: text('plate_normalized').notNull().unique(),
  plateDisplay: text('plate_display').notNull(),
  vehicleType: text('vehicle_type'),
  defaultPartyId: uuid('default_party_id'),
  notes: text('notes'),
  lastSeenAt: at('last_seen_at'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

export const drivers = pgTable('drivers', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  idNote: text('id_note'),
  isActive: boolean('is_active').notNull().default(true),
  lastSeenAt: at('last_seen_at'),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const weighbridgeTransactions = pgTable('weighbridge_transactions', {
  id: uuid('id').primaryKey(),
  reportNo: text('report_no').notNull().unique(),
  type: text('type').notNull(),
  status: text('status').notNull().default('open'),
  partyId: uuid('party_id').notNull(),
  itemId: uuid('item_id').notNull(),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id),
  plateFrontConfirmed: text('plate_front_confirmed'),
  plateRearConfirmed: text('plate_rear_confirmed'),
  driverName: text('driver_name'),
  driverPhone: text('driver_phone'),
  referenceNo: text('reference_no'),
  notes: text('notes'),
  grossKg: numeric('gross_kg', { precision: 18, scale: 3 }),
  tareKg: numeric('tare_kg', { precision: 18, scale: 3 }),
  netKg: numeric('net_kg', { precision: 18, scale: 3 }),
  openedBy: uuid('opened_by'),
  closedBy: uuid('closed_by'),
  openedAt: at('opened_at').notNull(),
  closedAt: at('closed_at'),
  stationId: uuid('station_id'),
  cancelReason: text('cancel_reason'),
  cancelledAt: at('cancelled_at'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
}, (t) => [index('wbt_opened').on(t.openedAt)]);

export const weighbridgePasses = pgTable('weighbridge_passes', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => weighbridgeTransactions.id),
  passNo: smallint('pass_no').notNull(),
  kind: text('kind').notNull(),
  weightKg: numeric('weight_kg', { precision: 18, scale: 3 }).notNull(),
  weightSource: text('weight_source').notNull(),
  manualReason: text('manual_reason'),
  scaleReadingId: uuid('scale_reading_id'),
  capturedAt: at('captured_at').notNull(),
  operatorId: uuid('operator_id'),
  plateFront: text('plate_front'),
  plateRear: text('plate_rear'),
  verificationStatus: text('verification_status').notNull().default('pending'),
  verifiedBy: uuid('verified_by'),
  verifiedAt: at('verified_at'),
  flags: jsonb('flags').notNull().default([]),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const weighbridgePassImages = pgTable('weighbridge_pass_images', {
  passId: uuid('pass_id').notNull().references(() => weighbridgePasses.id),
  slot: text('slot').notNull(),
  evidenceId: uuid('evidence_id'),
  plateReadingId: uuid('plate_reading_id'),
  weightReadingId: uuid('weight_reading_id'),
  textReadingId: uuid('text_reading_id'),
  missingReason: text('missing_reason'),
}, (t) => [primaryKey({ columns: [t.passId, t.slot] })]);

export const weighbridgeAllocations = pgTable('weighbridge_allocations', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => weighbridgeTransactions.id),
  batchId: uuid('batch_id'),
  itemId: uuid('item_id').notNull(),
  weightKg: numeric('weight_kg', { precision: 18, scale: 3 }).notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const weighbridgeEvents = pgTable('weighbridge_events', {
  id: uuid('id').primaryKey(),
  transactionId: uuid('transaction_id').notNull().references(() => weighbridgeTransactions.id),
  at: at('at').notNull(),
  kind: text('kind').notNull(),
  actorUserId: uuid('actor_user_id'),
  actorLabel: text('actor_label').notNull(),
  data: jsonb('data').notNull().default({}),
});

export const weighbridgeStockLinks = pgTable('weighbridge_stock_links', {
  transactionId: uuid('transaction_id').notNull().references(() => weighbridgeTransactions.id),
  movementId: uuid('movement_id').notNull(),
  kind: text('kind').notNull(),
  itemId: uuid('item_id').notNull(),
  batchId: uuid('batch_id'),
  lotId: uuid('lot_id'),
  qtyBase: numeric('qty_base', { precision: 18, scale: 3 }).notNull(),
}, (t) => [primaryKey({ columns: [t.transactionId, t.movementId] })]);
