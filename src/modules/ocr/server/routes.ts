import { z } from 'zod';
import { getStorage } from '@/adapters/storage';
import { db } from '@/db/client';
import { apiRoute } from '@/lib/api/route';
import { confirmReading, confirmSchema, evidenceSchema, getEvidence, OcrError, readingsSchema, saveEvidence, saveReadings } from './service';

export const evidenceUpload = apiRoute({ permission: 'ocr.read', raw: true, maxBodyBytes: 4_100_000, withTx: true, successStatus: 201 }, async (c) => {
  const form = await c.request.formData().catch(() => null);
  const file = form?.get('file');
  const meta = evidenceSchema.safeParse(Object.fromEntries([...(form?.entries() ?? [])].filter(([, v]) => typeof v === 'string')));
  if (!(file instanceof File) || !meta.success) throw new OcrError('invalid_upload');
  return saveEvidence(c.tx, getStorage(), meta.data, new Uint8Array(await file.arrayBuffer()), c);
});
export const evidenceImage = apiRoute({ permission: 'evidence.view', params: z.object({ id: z.string().uuid() }) }, async ({ params }) => {
  const found = await getEvidence(db, params.id);
  if (!found) throw new OcrError('evidence_not_found', {}, 404);
  const bytes = await getStorage().get(found.storageKey);
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
});
export const readingsCreate = apiRoute({ permission: 'ocr.read', body: readingsSchema, withTx: true, successStatus: 201 }, async (c) => saveReadings(c.tx, c.body));
export const confirmCreate = apiRoute({ permission: 'ocr.confirm', body: confirmSchema, withTx: true, successStatus: 201 }, async (c) => confirmReading(c.tx, c.body, c));
