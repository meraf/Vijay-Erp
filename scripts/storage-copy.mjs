// Copies every stored object from one storage driver to another (local, s3, vercel-blob), keeping keys identical so the
// `files` table and document rows stay valid. Safe to stop and start again: objects whose copy already has the same
// SHA-256 are skipped, and every copy is read back and hash-verified.
//
//   node --env-file=.env scripts/storage-copy.mjs --from vercel-blob --to local [--prefix documents/] [--dry-run]
//
// Settings: FROM_<NAME> / TO_<NAME> for each driver variable (FROM_STORAGE_LOCAL_DIR, TO_S3_BUCKET, FROM_BLOB_READ_WRITE_TOKEN ...);
// a name without the prefix is used when the prefixed one is not set.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { from: { type: 'string' }, to: { type: 'string' }, prefix: { type: 'string', default: '' }, 'dry-run': { type: 'boolean', default: false } } });
const DRIVERS = ['local', 's3', 'vercel-blob'];
if (!DRIVERS.includes(values.from) || !DRIVERS.includes(values.to)) {
  console.error('Usage: node --env-file=.env scripts/storage-copy.mjs --from <local|s3|vercel-blob> --to <local|s3|vercel-blob> [--prefix documents/] [--dry-run]');
  process.exit(2);
}
if (values.from === values.to && !process.env.FROM_STORAGE_LOCAL_DIR && !process.env.FROM_S3_BUCKET && !process.env.FROM_BLOB_READ_WRITE_TOKEN) {
  console.error('Source and destination are the same driver: set FROM_* and TO_* variables so they differ.');
  process.exit(2);
}

const setting = (side, name) => process.env[`${side}_${name}`] || process.env[name] || undefined;
const SAFE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const safeKey = (key) => {
  if (key.length > 512 || !key.split('/').every((s) => SAFE.test(s))) throw new Error(`unsafe key: ${key}`);
  return key;
};
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', json: 'application/json', csv: 'text/csv', txt: 'text/plain' };
const mimeOf = (key) => MIME[key.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const collect = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
};

function localDriver(side) {
  const root = path.resolve(setting(side, 'STORAGE_LOCAL_DIR') ?? '.data/storage');
  const file = (key) => path.join(root, safeKey(key));
  return {
    label: `local:${root}`,
    async list(prefix) {
      try {
        const entries = await readdir(root, { recursive: true, withFileTypes: true });
        return entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/')).filter((k) => k.startsWith(prefix)).sort();
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
    },
    async get(key) {
      try { return await readFile(file(key)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    },
    async put(key, body) {
      const target = file(key);
      await mkdir(path.dirname(target), { recursive: true });
      const temp = `${target}.${process.pid}.tmp`;
      try { await writeFile(temp, body); await rename(temp, target); } finally { await rm(temp, { force: true }); }
    },
  };
}

function s3Driver(side) {
  const Bucket = setting(side, 'S3_BUCKET');
  if (!Bucket) throw new Error(`${side}_S3_BUCKET (or S3_BUCKET) is not set`);
  let loaded;
  const load = () => (loaded ??= import('@aws-sdk/client-s3').then((sdk) => ({
    sdk,
    client: new sdk.S3Client({
      region: setting(side, 'S3_REGION') ?? 'us-east-1', endpoint: setting(side, 'S3_ENDPOINT'), forcePathStyle: setting(side, 'S3_FORCE_PATH_STYLE') === 'true',
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: setting(side, 'S3_ACCESS_KEY_ID') && setting(side, 'S3_SECRET_ACCESS_KEY') ? { accessKeyId: setting(side, 'S3_ACCESS_KEY_ID'), secretAccessKey: setting(side, 'S3_SECRET_ACCESS_KEY') } : undefined,
    }),
  })));
  return {
    label: `s3:${Bucket}`,
    async list(prefix) {
      const { sdk, client } = await load();
      const keys = [];
      let token;
      do {
        const out = await client.send(new sdk.ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        for (const item of out.Contents ?? []) if (item.Key) keys.push(item.Key);
        token = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (token);
      return keys.sort();
    },
    async get(key) {
      const { sdk, client } = await load();
      try { return await collect((await client.send(new sdk.GetObjectCommand({ Bucket, Key: safeKey(key) }))).Body); } catch (error) {
        if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) return null;
        throw error;
      }
    },
    async put(key, body) {
      const { sdk, client } = await load();
      await client.send(new sdk.PutObjectCommand({ Bucket, Key: safeKey(key), Body: body, ContentType: mimeOf(key), ContentLength: body.byteLength }));
    },
  };
}

function blobDriver(side) {
  const token = setting(side, 'BLOB_READ_WRITE_TOKEN');
  if (!token) throw new Error(`${side}_BLOB_READ_WRITE_TOKEN (or BLOB_READ_WRITE_TOKEN) is not set`);
  const sdk = () => import('@vercel/blob');
  return {
    label: 'vercel-blob',
    async list(prefix) {
      const { list } = await sdk();
      const keys = [];
      let cursor;
      do {
        const page = await list({ prefix, cursor, token });
        for (const blob of page.blobs) keys.push(blob.pathname);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return keys.sort();
    },
    async get(key) {
      const { head } = await sdk();
      let meta;
      try { meta = await head(safeKey(key), { token }); } catch (error) { if (error.name === 'BlobNotFoundError') return null; throw error; }
      const response = await fetch(meta.url);
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`blob read failed: ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    },
    async put(key, body) {
      const { put } = await sdk();
      await put(safeKey(key), body, { access: 'public', contentType: mimeOf(key), addRandomSuffix: false, allowOverwrite: true, token });
    },
  };
}

const make = (name, side) => (name === 'local' ? localDriver(side) : name === 's3' ? s3Driver(side) : blobDriver(side));
const source = make(values.from, 'FROM');
const target = make(values.to, 'TO');
console.log(`Copying ${source.label} -> ${target.label}${values.prefix ? ` (prefix ${values.prefix})` : ''}${values['dry-run'] ? ' [dry run]' : ''}`);

const keys = await source.list(values.prefix);
const count = { copied: 0, skipped: 0, failed: 0 };
let bytes = 0;
for (const [index, key] of keys.entries()) {
  const label = `[${index + 1}/${keys.length}] ${key}`;
  try {
    const body = await source.get(key);
    if (!body) throw new Error('missing in source');
    const hash = sha(body);
    const existing = await target.get(key);
    if (existing && sha(existing) === hash) { count.skipped += 1; console.log(`${label} skipped (already there)`); continue; }
    if (values['dry-run']) { count.copied += 1; bytes += body.byteLength; console.log(`${label} would copy ${body.byteLength} bytes`); continue; }
    await target.put(key, body);
    const back = await target.get(key);
    if (!back || sha(back) !== hash) throw new Error('hash mismatch after copy');
    count.copied += 1;
    bytes += body.byteLength;
    console.log(`${label} copied ${body.byteLength} bytes, sha256 ${hash.slice(0, 12)}`);
  } catch (error) {
    count.failed += 1;
    console.error(`${label} FAILED: ${error.message}`);
  }
}
console.log(`Done: ${count.copied} copied (${bytes} bytes), ${count.skipped} skipped, ${count.failed} failed, ${keys.length} total.`);
process.exit(count.failed > 0 ? 1 : 0);
