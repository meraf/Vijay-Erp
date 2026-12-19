import { Readable } from 'node:stream';
import { sha256Hex } from '@/lib/hash';
import { assertSafeKey } from './key';
import type { Storage } from './types';

/** The few object-store calls both S3 and Vercel Blob need. Drivers supply a real transport; tests supply a fake. */
export interface ObjectTransport {
  put(object: { key: string; body: Uint8Array; contentType: string }): Promise<void>;
  /** Size of the object, or null when it does not exist. */
  head(key: string): Promise<{ size: number } | null>;
  /** A byte stream (optionally a closed byte range), or null when the object does not exist. */
  read(key: string, range?: { start: number; end: number }): Promise<NodeJS.ReadableStream | null>;
  remove(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

export class StorageNotFoundError extends Error {
  readonly code = 'ENOENT';
  constructor(key: string) {
    super(`storage_object_not_found:${key}`);
    this.name = 'StorageNotFoundError';
  }
}

async function collect(stream: NodeJS.ReadableStream): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream as AsyncIterable<Uint8Array | string>) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
}

/** Turns any {@link ObjectTransport} into the app's `Storage` interface. */
export function createObjectStorage(transport: ObjectTransport): Storage {
  return {
    async put({ key, body, contentType, sha256 }) {
      assertSafeKey(key);
      const actual = await sha256Hex(body);
      if (sha256 && sha256 !== actual) throw new Error('checksum_mismatch');
      await transport.put({ key, body, contentType });
      return { sha256: actual, size: body.byteLength };
    },
    async get(key) {
      const stream = await transport.read(assertSafeKey(key));
      if (!stream) throw new StorageNotFoundError(key);
      return collect(stream);
    },
    async getStream(key, range) {
      const stream = await transport.read(assertSafeKey(key), range);
      if (!stream) throw new StorageNotFoundError(key);
      return stream;
    },
    async exists(key) {
      return (await transport.head(assertSafeKey(key))) !== null;
    },
    async delete(key) {
      await transport.remove(assertSafeKey(key));
    },
    async list(prefix) {
      return (await transport.list(prefix)).filter((key) => !key.split('/').some((s) => s.startsWith('.'))).sort();
    },
  };
}

/** Web ReadableStream (fetch body) to a Node stream. */
export function nodeStream(body: ReadableStream<Uint8Array> | null): NodeJS.ReadableStream | null {
  return body ? Readable.fromWeb(body as never) : null;
}
