import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getStorage } from '@/adapters/storage';
import { db } from '@/db/client';
import { MAX_BODY, fail, ok, samePullSignature, signPull, token } from '@/modules/sync/server/endpoint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Receives one plant file. Its record must already be here and the bytes must match the recorded hash. */
export async function PUT(request: Request) {
  const secret = token();
  if (!secret) return fail('not_configured', 503);
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail('invalid_batch', 400);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_BODY) return fail('too_large', 413);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const site = request.headers.get('x-sync-site') ?? '';
  const at = request.headers.get('x-sync-time') ?? '';
  const expected = signPull(secret, site, at, `blob:${id}`, hash);
  const fresh = Math.abs(Date.now() - Number(at)) < 300_000;
  if (!fresh || !samePullSignature(expected, request.headers.get('x-sync-signature') ?? '')) return fail('bad_signature', 401);
  const [file] = await db.execute(sql`select key, sha256, mime from files where id = ${id}::uuid`);
  if (!file || file.sha256 !== hash) return fail('invalid_batch', 409);
  const storage = getStorage();
  const key = String(file.key);
  if (!(await storage.exists(key))) await storage.put({ key, body: bytes, contentType: String(file.mime), sha256: hash });
  return ok({ stored: true });
}
