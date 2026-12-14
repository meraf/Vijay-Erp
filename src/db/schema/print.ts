import { bigint, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Mirrors db/migrations/0500_generated_documents.sql. */
export const generatedDocuments = pgTable('generated_documents', {
  id: uuid('id').primaryKey(),
  kind: text('kind').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  locale: text('locale').notNull(),
  version: integer('version').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256').notNull(),
  size: bigint('size', { mode: 'number' }).notNull(),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
