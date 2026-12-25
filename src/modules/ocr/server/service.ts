import { createHash } from 'node:crypto';
import { z } from 'zod';
import { storageKey, type Storage } from '@/adapters/storage';
import { newId } from '@/lib/ids';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, sql, type Executor } from '@/modules/inventory/server/sql';
import { getSetting } from '@/modules/settings/server';
import { jpegSize } from '../lib/jpeg';

export class OcrError extends Error {
  constructor(public code: string, public params: Record<string, unknown> = {}, public status = 400) { super(code); }
}
type Ctx = { actor: { userId: string | null; label: string }; now?: Date };

export const evidenceSchema = z.object({
  id: z.string().uuid(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  capturedAt: z.string().datetime(),
  stationId: z.string().uuid().nullish(),
  slot: z.enum(['front', 'rear', 'middle', 'fourth']).nullish(),
  deviceFingerprint: z.string().max(200).nullish(),
});
export const readingsSchema = z.object({
  evidenceId: z.string().uuid(),
  readings: z.array(z.object({
    id: z.string().uuid(), kind: z.enum(['plate', 'weight', 'text']), rawText: z.string().max(500),
    normalizedValue: z.string().max(100).nullish(), confidence: z.number().min(0).max(1),
    engine: z.string().min(1).max(60), engineVersion: z.string().min(1).max(60), bbox: z.unknown().optional(),
    candidates: z.array(z.object({ text: z.string().max(100), confidence: z.number().min(0).max(1) })).max(20).default([]),
  })).min(1).max(20),
});
export const confirmSchema = z.object({
  readingId: z.string().uuid(),
  status: z.enum(['confirmed_as_read', 'overridden', 'rejected']),
  confirmedValue: z.string().trim().max(100).nullish(),
  reason: z.string().trim().max(300).nullish(),
});

export const getEvidence = (tx: Executor, id: string) =>
  one<{ id: string; storageKey: string; sha256: string }>(tx, sql`SELECT id, storage_key AS "storageKey", sha256 FROM evidence_images WHERE id = ${id}::uuid`);

export async function saveEvidence(tx: Executor, storage: Storage, input: z.output<typeof evidenceSchema>, body: Uint8Array, { actor, now = new Date() }: Ctx) {
  if (createHash('sha256').update(body).digest('hex') !== input.sha256) throw new OcrError('hash_mismatch');
  const size = jpegSize(body);
  if (!size || body.length > 4_000_000) throw new OcrError('invalid_image');
  const existing = await getEvidence(tx, input.id);
  if (existing) {
    if (existing.sha256 !== input.sha256) throw new OcrError('evidence_conflict', {}, 409);
    return { id: existing.id, replayed: true };
  }
  const key = storageKey('evidence', 'jpg', now);
  await storage.put({ key, body, contentType: 'image/jpeg', sha256: input.sha256 });
  await tx.execute(sql`
    INSERT INTO evidence_images (id, storage_key, sha256, size, mime, width, height, captured_at, station_id, slot, device_fingerprint, created_by)
    VALUES (${input.id}::uuid, ${key}, ${input.sha256}, ${body.length}, 'image/jpeg', ${size.width}, ${size.height}, ${input.capturedAt}::timestamptz,
      ${input.stationId ?? null}::uuid, ${input.slot ?? null}, ${input.deviceFingerprint ?? null}, ${actor.userId}::uuid)`);
  await writeAudit(tx, { action: 'evidence.save', entityType: 'evidence_image', entityId: input.id, actor, at: now, after: { sha256: input.sha256, size: body.length } });
  return { id: input.id, replayed: false };
}

export async function saveReadings(tx: Executor, input: z.output<typeof readingsSchema>) {
  if (!(await getEvidence(tx, input.evidenceId))) throw new OcrError('evidence_not_found', {}, 404);
  for (const r of input.readings) {
    await tx.execute(sql`
      INSERT INTO ocr_readings (id, evidence_id, kind, raw_text, normalized_value, confidence, engine, engine_version, bbox, candidates)
      VALUES (${r.id}::uuid, ${input.evidenceId}::uuid, ${r.kind}, ${r.rawText}, ${r.normalizedValue ?? null}, ${r.confidence},
        ${r.engine}, ${r.engineVersion}, ${jsonb(r.bbox ?? null)}, ${jsonb(r.candidates)}) ON CONFLICT (id) DO NOTHING`);
  }
  return { ids: input.readings.map((r) => r.id) };
}

export async function confirmReading(tx: Executor, input: z.output<typeof confirmSchema>, { actor, now = new Date() }: Ctx) {
  const reading = await one<{ original: string }>(tx, sql`SELECT COALESCE(normalized_value, raw_text) AS original FROM ocr_readings WHERE id = ${input.readingId}::uuid`);
  if (!reading) throw new OcrError('reading_not_found', {}, 404);
  const value = input.status === 'rejected' ? null : input.confirmedValue || null;
  if (input.status !== 'rejected' && (!value || (value === reading.original) !== (input.status === 'confirmed_as_read'))) throw new OcrError('confirm_mismatch');
  if (input.status === 'overridden' && (input.reason?.length ?? 0) < 3 && (await getSetting<boolean>(tx, 'ocr.require_override_reason'))) throw new OcrError('reason_required');
  const id = newId();
  await tx.execute(sql`
    INSERT INTO ocr_confirmations (id, reading_id, confirmed_value, status, original_value, reason, user_id, at)
    VALUES (${id}::uuid, ${input.readingId}::uuid, ${value}, ${input.status}, ${reading.original}, ${input.reason ?? null}, ${actor.userId}::uuid, ${now.toISOString()}::timestamptz)`);
  await writeAudit(tx, { action: `ocr.${input.status}`, entityType: 'ocr_reading', entityId: input.readingId, actor, at: now, after: { value, original: reading.original }, reason: input.reason ?? null });
  return { id };
}
