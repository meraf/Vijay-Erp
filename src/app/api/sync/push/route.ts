import { z } from 'zod';
import { serverEnv } from '@/config/env';
import { classify } from '@/modules/sync/config';
import { verifyBatch } from '@/modules/sync/protocol';
import { applyBatch } from '@/modules/sync/server/apply';
import { MAX_BODY, fail, ok, schemaVersion, token } from '@/modules/sync/server/endpoint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const text = z.string().min(1).max(200);
const seq = z.string().regex(/^\d{1,18}$/);
const body = z.object({
  siteId: text, batchId: text, fromSeq: seq, toSeq: seq, schemaVersion: text, checksum: text, signature: text,
  rows: z.array(z.object({ seq, table: text, rowId: z.string().max(500), op: z.enum(['upsert', 'delete']), row: z.record(z.string(), z.unknown()) })).min(1).max(1000),
});

export async function POST(request: Request) {
  const secret = token();
  if (!secret) return fail('not_configured', 503);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY) return fail('too_large', 413);
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return fail('invalid_batch', 400); }
  const parsed = body.safeParse(json);
  if (!parsed.success) return fail('invalid_batch', 400);
  const batch = parsed.data;
  if (!verifyBatch(batch, secret)) return fail('bad_signature', 401);
  const local = await schemaVersion();
  if (batch.schemaVersion !== local) return fail('schema_mismatch', 409, { local, remote: batch.schemaVersion });
  for (const { table } of batch.rows) {
    const kind = classify(table);
    if (!kind || kind === 'never') return fail('table_refused', 422, { table });
    if (kind === 'payroll' && !serverEnv().SYNC_ALLOW_PAYROLL) return fail('payroll_refused', 422);
  }
  try {
    return ok(await applyBatch(batch, 'site'));
  } catch (error) {
    console.error('sync push failed', error);
    return fail('apply_failed', 500);
  }
}
