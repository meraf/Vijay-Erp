import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getStorage } from '@/adapters/storage';
import { db } from '@/db/client';
import { MAX_PARTS, chunkSignText, isBlobSource, statusSignText, type BlobSource } from '@/modules/sync/blob';
import { BlobError, blobFiles, haveParts, receiveChunk, type BlobRecord } from '@/modules/sync/server/blob';
import { MAX_BODY, fail, ok, samePullSignature, signPull, token } from '@/modules/sync/server/endpoint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function read(request: Request) {
  const q = new URL(request.url).searchParams;
  const source = q.get('source') ?? 'files';
  const id = q.get('id') ?? '';
  const count = Number(q.get('parts') ?? 1);
  const index = Number(q.get('part') ?? 0);
  const valid = isBlobSource(source) && /^[0-9a-f-]{36}$/i.test(id)
    && Number.isInteger(count) && count >= 1 && count <= MAX_PARTS && Number.isInteger(index) && index >= 0 && index < count;
  return valid ? { source: source as BlobSource, id, count, index } : null;
}

function signed(request: Request, secret: string, what: string, hash: string) {
  const at = request.headers.get('x-sync-time') ?? '';
  const expected = signPull(secret, request.headers.get('x-sync-site') ?? '', at, what, hash);
  return Math.abs(Date.now() - Number(at)) < 300_000 && samePullSignature(expected, request.headers.get('x-sync-signature') ?? '');
}

/** The record must have arrived first: it says where the file goes and what its hash is. */
async function recordOf(source: BlobSource, id: string): Promise<BlobRecord | null> {
  const [f] = await db.execute(sql`select key, sha256, mime from ${blobFiles()} f where source = ${source} and id = ${id}::uuid`);
  return f ? { key: String(f.key), sha256: String(f.sha256), mime: String(f.mime) } : null;
}

/** Which parts are already here, so an interrupted copy carries on. */
export async function GET(request: Request) {
  const secret = token();
  if (!secret) return fail('not_configured', 503);
  const input = read(request);
  if (!input) return fail('invalid_batch', 400);
  if (!signed(request, secret, statusSignText(input.source, input.id, input.count), '')) return fail('bad_signature', 401);
  const record = await recordOf(input.source, input.id);
  if (!record) return fail('invalid_batch', 409);
  return ok(await haveParts(getStorage(), input.source, input.id, record, input.count));
}

/** Receives one plant file, or one part of a large one. */
export async function PUT(request: Request) {
  const secret = token();
  if (!secret) return fail('not_configured', 503);
  const input = read(request);
  if (!input) return fail('invalid_batch', 400);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_BODY) return fail('too_large', 413);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (!signed(request, secret, chunkSignText(input.source, input.id, input.index, input.count), hash)) return fail('bad_signature', 401);
  const record = await recordOf(input.source, input.id);
  if (!record) return fail('invalid_batch', 409);
  try {
    return ok(await receiveChunk(getStorage(), { ...input, record, bytes }));
  } catch (error) {
    if (error instanceof BlobError) return fail(error.code, 409);
    throw error;
  }
}
