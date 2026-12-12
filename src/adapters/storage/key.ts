import { newId } from '@/lib/ids';

/** No empty, hidden, "." or ".." segments, no backslashes or absolute paths. */
export function assertSafeKey(key: string): string {
  if (key.length > 512 || !key.split('/').every((s) => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(s))) throw new Error('invalid_storage_key');
  return key;
}

export function storageKey(purpose: string, extension: string, now = new Date()) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return assertSafeKey(`${purpose}/${now.getUTCFullYear()}/${month}/${newId()}.${extension.toLowerCase()}`);
}
