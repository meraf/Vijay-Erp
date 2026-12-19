import type { Storage } from './types';
import { createObjectStorage, nodeStream, type ObjectTransport } from './object';

/**
 * Vercel Blob transport. Objects are stored with a URL that is never shown to users: every download goes through
 * `GET /api/files/...`, which checks the permission first. Keys are kept exactly (no random suffix) so the `files` table stays the index.
 */
export function createBlobTransport(token: string | undefined): ObjectTransport {
  const sdk = () => import('@vercel/blob');
  const find = async (key: string) => {
    const { head } = await sdk();
    try {
      return await head(key, { token });
    } catch (error) {
      if (error instanceof Error && error.name === 'BlobNotFoundError') return null;
      throw error;
    }
  };
  return {
    async put({ key, body, contentType }) {
      const { put } = await sdk();
      await put(key, Buffer.from(body), { access: 'public', contentType, addRandomSuffix: false, allowOverwrite: true, token });
    },
    async head(key) {
      const meta = await find(key);
      return meta ? { size: meta.size } : null;
    },
    async read(key, range) {
      const meta = await find(key);
      if (!meta) return null;
      const response = await fetch(meta.url, { headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined });
      if (response.status === 404) return null;
      if (!response.ok && response.status !== 206) throw new Error(`blob_read_failed:${response.status}`);
      return nodeStream(response.body);
    },
    async remove(key) {
      const meta = await find(key);
      if (!meta) return;
      const { del } = await sdk();
      await del(meta.url, { token });
    },
    async list(prefix) {
      const { list } = await sdk();
      const keys: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix, cursor, token });
        for (const blob of page.blobs) keys.push(blob.pathname);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return keys;
    },
  };
}

export const createBlobStorage = (token: string | undefined, transport: ObjectTransport = createBlobTransport(token)): Storage => createObjectStorage(transport);
