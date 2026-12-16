import { integer, jsonb, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/1000_ocr.sql. All three tables are append-only. */
const at = (name: string) => timestamp(name, { withTimezone: true });

export const evidenceImages = pgTable('evidence_images', {
  id: uuid('id').primaryKey(),
  storageKey: text('storage_key').notNull().unique(),
  sha256: text('sha256').notNull(),
  size: integer('size').notNull(),
  mime: text('mime').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  capturedAt: at('captured_at').notNull(),
  stationId: uuid('station_id'),
  slot: text('slot'),
  deviceFingerprint: text('device_fingerprint'),
  captureMeta: jsonb('capture_meta').notNull().default({}),
  createdBy: uuid('created_by'),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const ocrReadings = pgTable('ocr_readings', {
  id: uuid('id').primaryKey(),
  evidenceId: uuid('evidence_id').notNull().references(() => evidenceImages.id),
  kind: text('kind').notNull(),
  rawText: text('raw_text').notNull(),
  normalizedValue: text('normalized_value'),
  confidence: numeric('confidence', { precision: 5, scale: 4 }).notNull(),
  engine: text('engine').notNull(),
  engineVersion: text('engine_version').notNull(),
  bbox: jsonb('bbox'),
  candidates: jsonb('candidates').notNull().default([]),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const ocrConfirmations = pgTable('ocr_confirmations', {
  id: uuid('id').primaryKey(),
  readingId: uuid('reading_id').notNull().references(() => ocrReadings.id),
  confirmedValue: text('confirmed_value'),
  status: text('status').notNull(),
  originalValue: text('original_value'),
  reason: text('reason'),
  userId: uuid('user_id').notNull(),
  at: at('at').notNull().defaultNow(),
});
