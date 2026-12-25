import { jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/0900_cameras.sql. */
const at = (name: string) => timestamp(name, { withTimezone: true });

export const stations = pgTable('stations', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('weighbridge'),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const cameraAssignments = pgTable('camera_assignments', {
  id: uuid('id').primaryKey(),
  stationId: uuid('station_id').notNull().references(() => stations.id),
  slot: text('slot').notNull(),
  sourceType: text('source_type').notNull(),
  deviceFingerprint: text('device_fingerprint').notNull(),
  displayName: text('display_name').notNull(),
  config: jsonb('config').notNull().default({}),
  purpose: text('purpose').notNull(),
  roi: jsonb('roi'),
  status: text('status').notNull().default('connected'),
  lastSeenAt: at('last_seen_at'),
}, (t) => [
  unique('camera_assignments_station_id_slot_key').on(t.stationId, t.slot),
  unique('camera_assignments_station_id_device_fingerprint_key').on(t.stationId, t.deviceFingerprint),
]);

export const cameraEvents = pgTable('camera_events', {
  id: uuid('id').primaryKey(),
  stationId: uuid('station_id').notNull().references(() => stations.id),
  slot: text('slot'),
  event: text('event').notNull(),
  deviceFingerprint: text('device_fingerprint').notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
});
