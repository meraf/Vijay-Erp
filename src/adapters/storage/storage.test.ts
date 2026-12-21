import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '@/config/env';
import { sha256Hex } from '@/lib/hash';
import { createStorage } from './index';
import { createObjectStorage, StorageNotFoundError, type ObjectTransport } from './object';

function fakeTransport() {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const transport: ObjectTransport = {
    async put({ key, body, contentType }) { objects.set(key, { body, contentType }); },
    async head(key) { const o = objects.get(key); return o ? { size: o.body.byteLength } : null; },
    async read(key, range) {
      const o = objects.get(key);
      if (!o) return null;
      return Readable.from([Buffer.from(range ? o.body.subarray(range.start, range.end + 1) : o.body)]);
    },
    async remove(key) { objects.delete(key); },
    async list(prefix) { return [...objects.keys()].filter((k) => k.startsWith(prefix)); },
  };
  return { objects, transport };
}
const bytes = (text: string) => new TextEncoder().encode(text);
const text = async (stream: NodeJS.ReadableStream) => { const parts: Buffer[] = []; for await (const c of stream) parts.push(Buffer.from(c)); return Buffer.concat(parts).toString(); };

describe('object storage over a fake transport (what s3 and vercel-blob both use)', () => {
  it('stores, hashes, reads, ranges, lists and deletes', async () => {
    const { transport, objects } = fakeTransport();
    const storage = createObjectStorage(transport);
    const result = await storage.put({ key: 'documents/2026/12/a.pdf', body: bytes('0123456789'), contentType: 'application/pdf' });
    expect(result).toEqual({ sha256: await sha256Hex(bytes('0123456789')), size: 10 });
    expect(objects.get('documents/2026/12/a.pdf')?.contentType).toBe('application/pdf');
    expect(await storage.exists('documents/2026/12/a.pdf')).toBe(true);
    expect(Buffer.from(await storage.get('documents/2026/12/a.pdf')).toString()).toBe('0123456789');
    expect(await text(await storage.getStream('documents/2026/12/a.pdf', { start: 2, end: 4 }))).toBe('234');
    await storage.put({ key: 'other/b.png', body: bytes('x'), contentType: 'image/png' });
    expect(await storage.list('documents/')).toEqual(['documents/2026/12/a.pdf']);
    await storage.delete('documents/2026/12/a.pdf');
    expect(await storage.exists('documents/2026/12/a.pdf')).toBe(false);
  });
  it('rejects a wrong checksum and unsafe keys, and reports missing objects', async () => {
    const storage = createObjectStorage(fakeTransport().transport);
    await expect(storage.put({ key: 'a/b.txt', body: bytes('x'), contentType: 'text/plain', sha256: '0'.repeat(64) })).rejects.toThrow('checksum_mismatch');
    await expect(storage.put({ key: '../escape.txt', body: bytes('x'), contentType: 'text/plain' })).rejects.toThrow('invalid_storage_key');
    await expect(storage.get('missing/x.txt')).rejects.toBeInstanceOf(StorageNotFoundError);
    await expect(storage.getStream('missing/x.txt')).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

const sent: { name: string; input: Record<string, unknown> }[] = [];
const clientConfig: Record<string, unknown>[] = [];
let s3Objects = new Map<string, Buffer>();
vi.mock('@aws-sdk/client-s3', () => {
  const command = (name: string) => class { input: Record<string, unknown>; constructor(input: Record<string, unknown>) { this.input = input; (this as { name?: string }).name = name; } };
  class S3Client {
    constructor(config: Record<string, unknown>) { clientConfig.push(config); }
    async send(cmd: { name: string; input: Record<string, unknown> }) {
      sent.push({ name: cmd.name, input: cmd.input });
      const key = cmd.input.Key as string;
      if (cmd.name === 'PutObjectCommand') { s3Objects.set(key, Buffer.from(cmd.input.Body as Uint8Array)); return {}; }
      if (cmd.name === 'HeadObjectCommand' || cmd.name === 'GetObjectCommand') {
        const body = s3Objects.get(key);
        if (!body) throw Object.assign(new Error('nf'), { name: cmd.name === 'HeadObjectCommand' ? 'NotFound' : 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
        if (cmd.name === 'HeadObjectCommand') return { ContentLength: body.length };
        const range = /bytes=(\d+)-(\d+)/.exec(String(cmd.input.Range ?? ''));
        return { Body: Readable.from([range ? body.subarray(Number(range[1]), Number(range[2]) + 1) : body]) };
      }
      if (cmd.name === 'DeleteObjectCommand') { s3Objects.delete(key); return {}; }
      const prefix = String(cmd.input.Prefix ?? '');
      const keys = [...s3Objects.keys()].filter((k) => k.startsWith(prefix));
      return cmd.input.ContinuationToken ? { Contents: keys.slice(1).map((Key) => ({ Key })), IsTruncated: false } : { Contents: keys.slice(0, 1).map((Key) => ({ Key })), IsTruncated: keys.length > 1, NextContinuationToken: 'next' };
    }
  }
  return { S3Client, PutObjectCommand: command('PutObjectCommand'), HeadObjectCommand: command('HeadObjectCommand'), GetObjectCommand: command('GetObjectCommand'), DeleteObjectCommand: command('DeleteObjectCommand'), ListObjectsV2Command: command('ListObjectsV2Command') };
});

describe('s3 driver (AWS SDK faked)', () => {
  beforeEach(() => { sent.length = 0; clientConfig.length = 0; s3Objects = new Map(); });
  it('uses MinIO settings, streams ranges, pages listings and maps missing keys', async () => {
    const { createS3Storage } = await import('./s3');
    const storage = createS3Storage({ bucket: 'plant', region: 'us-east-1', endpoint: 'http://minio:9000', accessKeyId: 'k', secretAccessKey: 's', forcePathStyle: true });
    await storage.put({ key: 'weighbridge-photo/a.jpg', body: bytes('abcdef'), contentType: 'image/jpeg' });
    await storage.put({ key: 'weighbridge-photo/b.jpg', body: bytes('xyz'), contentType: 'image/jpeg' });
    expect(clientConfig[0]).toMatchObject({ endpoint: 'http://minio:9000', forcePathStyle: true, region: 'us-east-1', credentials: { accessKeyId: 'k', secretAccessKey: 's' } });
    expect(sent[0]!.input).toMatchObject({ Bucket: 'plant', Key: 'weighbridge-photo/a.jpg', ContentType: 'image/jpeg', ContentLength: 6 });
    expect(await text(await storage.getStream('weighbridge-photo/a.jpg', { start: 1, end: 3 }))).toBe('bcd');
    expect(sent.at(-1)!.input.Range).toBe('bytes=1-3');
    expect(await storage.list('weighbridge-photo/')).toEqual(['weighbridge-photo/a.jpg', 'weighbridge-photo/b.jpg']);
    expect(await storage.exists('weighbridge-photo/none.jpg')).toBe(false);
    await expect(storage.get('weighbridge-photo/none.jpg')).rejects.toBeInstanceOf(StorageNotFoundError);
    await storage.delete('weighbridge-photo/a.jpg');
    expect(await storage.exists('weighbridge-photo/a.jpg')).toBe(false);
  });
});

const blobs = new Map<string, Buffer>();
vi.mock('@vercel/blob', () => {
  class BlobNotFoundError extends Error { constructor() { super('nf'); this.name = 'BlobNotFoundError'; } }
  return {
    put: async (key: string, body: Buffer, options: Record<string, unknown>) => { blobs.set(key, body); blobs.set('__options', Buffer.from(JSON.stringify(options))); return { url: `https://blob.test/${key}` }; },
    head: async (key: string) => { const b = blobs.get(key); if (!b) throw new BlobNotFoundError(); return { url: `https://blob.test/${key}`, size: b.length }; },
    del: async (url: string) => { blobs.delete(url.replace('https://blob.test/', '')); },
    list: async ({ prefix }: { prefix: string }) => ({ blobs: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false }),
  };
});

describe('vercel-blob driver (SDK faked)', () => {
  it('keeps exact keys, reads through the stored URL with ranges and deletes by URL', async () => {
    const fetchMock = vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
      const body = blobs.get(String(url).replace('https://blob.test/', ''))!;
      const range = /bytes=(\d+)-(\d+)/.exec(init?.headers?.Range ?? '');
      return new Response(new Uint8Array(range ? body.subarray(Number(range[1]), Number(range[2]) + 1) : body), { status: range ? 206 : 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { createBlobStorage } = await import('./vercel-blob');
    const storage = createBlobStorage('token');
    await storage.put({ key: 'documents/2026/12/a.pdf', body: bytes('0123456789'), contentType: 'application/pdf' });
    expect(JSON.parse(blobs.get('__options')!.toString())).toMatchObject({ access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/pdf', token: 'token' });
    expect(await storage.exists('documents/2026/12/a.pdf')).toBe(true);
    expect(await text(await storage.getStream('documents/2026/12/a.pdf', { start: 3, end: 5 }))).toBe('345');
    expect(Buffer.from(await storage.get('documents/2026/12/a.pdf')).toString()).toBe('0123456789');
    expect(await storage.list('documents/')).toEqual(['documents/2026/12/a.pdf']);
    await storage.delete('documents/2026/12/a.pdf');
    expect(await storage.exists('documents/2026/12/a.pdf')).toBe(false);
    await expect(storage.get('documents/2026/12/a.pdf')).rejects.toBeInstanceOf(StorageNotFoundError);
    vi.unstubAllGlobals();
  });
});

describe('createStorage', () => {
  it('follows parseEnv: local by default, Blob when its token exists, s3 when chosen', () => {
    expect(parseEnv({}).STORAGE_DRIVER).toBe('local');
    expect(parseEnv({ BLOB_READ_WRITE_TOKEN: 't' }).STORAGE_DRIVER).toBe('vercel-blob');
    for (const env of [{}, { BLOB_READ_WRITE_TOKEN: 't' }, { STORAGE_DRIVER: 's3', S3_BUCKET: 'b' }]) {
      const storage = createStorage(parseEnv(env));
      expect(typeof storage.put).toBe('function');
      expect(typeof storage.getStream).toBe('function');
    }
  });
  it('refuses s3 without a bucket', () => {
    expect(() => createStorage(parseEnv({ STORAGE_DRIVER: 's3' }))).toThrow('storage_not_configured:S3_BUCKET');
  });
});
