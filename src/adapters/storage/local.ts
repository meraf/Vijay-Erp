import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import { assertSafeKey } from './key';
import type { Storage } from './types';

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

export function createLocalStorage(rootDir: string): Storage {
  const root = path.resolve(rootDir);
  const file = (key: string) => path.join(root, assertSafeKey(key));
  return {
    async put({ key, body, sha256 }) {
      const target = file(key);
      const actual = await sha256Hex(body);
      if (sha256 && sha256 !== actual) throw new Error('checksum_mismatch');
      await mkdir(path.dirname(target), { recursive: true });
      const temp = path.join(path.dirname(target), `.${newId()}.tmp`);
      try {
        await writeFile(temp, body);
        await rename(temp, target);
      } finally {
        await rm(temp, { force: true });
      }
      return { sha256: actual, size: body.byteLength };
    },
    get: async (key) => readFile(file(key)),
    getStream: async (key, range) => createReadStream(file(key), range),
    async exists(key) {
      try {
        return (await stat(file(key))).isFile();
      } catch (error) {
        if (missing(error)) return false;
        throw error;
      }
    },
    delete: async (key) => rm(file(key), { force: true }),
    async list(prefix) {
      try {
        const entries = await readdir(root, { recursive: true, withFileTypes: true });
        return entries
          .filter((e) => e.isFile() && !e.name.startsWith('.'))
          .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
          .filter((key) => key.startsWith(prefix))
          .sort();
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
    },
  };
}
