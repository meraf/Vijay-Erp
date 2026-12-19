import { Readable } from 'node:stream';
import { z } from 'zod';
import { getStorage } from '@/adapters/storage';
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { etagMatches, parseRange } from '../lib/purposes';
import { deleteFile, findFileByKey, readPermission, storeFile } from './index';

const params = z.object({ key: z.array(z.string().min(1).max(200)).min(1).max(8) });
const MAX_UPLOAD = 4_000_000;

/**
 * POST /api/files (multipart: `purpose`, `file`, optional `sha256`). Checks the purpose's permission, size, type and real
 * content, re-computes the hash and answers the stored record. Identical bytes for the same purpose return the same record.
 */
export const filesUploadRoute = apiRoute({ raw: true, maxBodyBytes: MAX_UPLOAD, successStatus: 201, withTx: true, rateLimit: { limit: 60, windowSeconds: 60, name: 'files.upload' } }, async (c) => {
  let form: FormData;
  try {
    form = await c.request.formData();
  } catch {
    throw new AppError('invalid_upload', {}, 400);
  }
  const purpose = form.get('purpose');
  const file = form.get('file');
  const claimed = form.get('sha256');
  if (typeof purpose !== 'string' || !(file instanceof File)) throw new AppError('invalid_upload', {}, 400);
  if (file.size > MAX_UPLOAD) throw new AppError('payload_too_large', { maxBytes: MAX_UPLOAD }, 413);
  const body = new Uint8Array(await file.arrayBuffer());
  return storeFile(c.tx, getStorage(), { purpose, mime: file.type, body, sha256: typeof claimed === 'string' && claimed !== '' ? claimed : null },
    { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId });
});

/** GET /api/files/<key>: streams the stored file after checking the purpose's read permission. ETag, 304 and single Range supported. */
export const filesGetRoute = apiRoute({ params }, async (c) => {
  const key = c.params.key.join('/');
  const record = await findFileByKey(c.tx, key);
  if (!record) throw new AppError('file_not_found', {}, 404);
  const permission = readPermission(record.purpose);
  if (!c.actor.can(permission)) throw new AppError('forbidden', { permission }, 403);

  const etag = `"${record.sha256}"`;
  const base: Record<string, string> = {
    ETag: etag, 'Accept-Ranges': 'bytes', 'Content-Type': record.mime, 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Disposition': `inline; filename="${key.split('/').pop()}"`,
  };
  if (etagMatches(c.request.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': base['Cache-Control']! } });

  const range = parseRange(c.request.headers.get('range'), record.size);
  if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${record.size}` } });
  const stream = await getStorage().getStream(key, range ?? undefined);
  const body = Readable.toWeb(stream as Readable) as ReadableStream;
  if (range) {
    return new Response(body, { status: 206, headers: { ...base, 'Content-Length': String(range.end - range.start + 1), 'Content-Range': `bytes ${range.start}-${range.end}/${record.size}` } });
  }
  return new Response(body, { status: 200, headers: { ...base, 'Content-Length': String(record.size) } });
});

/** DELETE /api/files/<key>: only for files nothing refers to. Needs the purpose's write permission. */
export const filesDeleteRoute = apiRoute({ params, withTx: true }, async (c) =>
  deleteFile(c.tx, getStorage(), c.params.key.join('/'), { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId }));
