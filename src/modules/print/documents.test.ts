import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createLocalStorage } from '@/adapters/storage/local';
import { newId } from '@/lib/ids';

// A separate variable: these tests add permanent rows, so they must never touch real data.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('generated documents (needs a migrated test database)', () => {
  it('versions concurrently, verifies the stored bytes and refuses changes', async () => {
    process.env.DATABASE_URL = url;
    const { saveGeneratedDocument, getGeneratedDocument } = await import('./server/documents');
    const { db } = await import('@/db/client');
    const directory = await mkdtemp(path.join(tmpdir(), 'documents-'));
    const storage = createLocalStorage(directory);
    const input = { kind: 'report', entityType: 'test', entityId: newId(), locale: 'am' as const, body: new TextEncoder().encode('%PDF-1.7 test') };
    try {
      const saved = await Promise.all([1, 2, 3].map(() => saveGeneratedDocument(input, { storage })));
      expect(saved.map((row) => row.version).sort()).toEqual([1, 2, 3]);
      const first = saved[0]!;
      expect((await getGeneratedDocument(first.id, { storage }))?.body.toString()).toBe('%PDF-1.7 test');
      expect(await getGeneratedDocument(newId(), { storage })).toBeNull();
      expect(await getGeneratedDocument('not-an-id', { storage })).toBeNull();
      await writeFile(path.join(directory, first.storageKey), 'altered');
      await expect(getGeneratedDocument(first.id, { storage })).rejects.toThrow('document_tampered');
      await expect(db.execute(sql`delete from generated_documents`)).rejects.toThrow();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
