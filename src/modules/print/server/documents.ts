import { and, eq, max, sql } from 'drizzle-orm';
import { storageKey } from '@/adapters/storage/key';
import type { Storage } from '@/adapters/storage/types';
import { db, withTx, type Tx } from '@/db/client';
import { generatedDocuments } from '@/db/schema/print';
import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import type { Locale } from '../lib/types';

export interface DocumentInput {
  kind: string;
  entityType: string;
  entityId: string;
  locale: Locale;
  body: Uint8Array;
  createdBy?: string | null;
}
export type GeneratedDocument = typeof generatedDocuments.$inferSelect;
/** Pass `tx` to join the caller's transaction, so the audit entry commits with the record. */
export interface DocumentDeps { storage: Storage; tx?: Tx }

/** Stores the bytes, then records them as the next version for this entity and language. */
export async function saveGeneratedDocument(input: DocumentInput, { storage, tx }: DocumentDeps): Promise<GeneratedDocument> {
  const key = storageKey('documents', 'pdf');
  const { sha256, size } = await storage.put({ key, body: input.body, contentType: 'application/pdf' });
  const { kind, entityType, entityId, locale, createdBy = null } = input;
  const insert = async (t: Tx) => {
    // One writer per series until commit, so two devices cannot take the same version.
    await t.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([kind, entityType, entityId, locale])}, 0))`);
    const [last] = await t.select({ version: max(generatedDocuments.version) }).from(generatedDocuments).where(and(
      eq(generatedDocuments.kind, kind), eq(generatedDocuments.entityType, entityType),
      eq(generatedDocuments.entityId, entityId), eq(generatedDocuments.locale, locale)));
    const [row] = await t.insert(generatedDocuments)
      .values({ id: newId(), kind, entityType, entityId, locale, version: (last?.version ?? 0) + 1, storageKey: key, sha256, size, createdBy })
      .returning();
    return row!;
  };
  try {
    return tx ? await insert(tx) : await withTx(insert);
  } catch (error) {
    await storage.delete(key).catch(() => {});
    throw error;
  }
}

/** Returns null when unknown; throws if the stored bytes no longer match the recorded hash. */
export async function getGeneratedDocument(id: string, { storage, tx }: DocumentDeps) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [row] = await (tx ?? db).select().from(generatedDocuments).where(eq(generatedDocuments.id, id));
  if (!row) return null;
  const body = await storage.get(row.storageKey);
  if ((await sha256Hex(body)) !== row.sha256) throw new Error('document_tampered');
  return { ...row, body };
}
