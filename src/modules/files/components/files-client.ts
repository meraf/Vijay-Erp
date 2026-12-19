import { ApiError } from '@/lib/api/client';
import { sha256Hex } from '@/lib/hash';
import { newId } from '@/lib/ids';
import type { FileRecord } from '../server';
import type { FilePurpose } from '../lib/purposes';

export type UploadedFile = FileRecord & { duplicate: boolean };

/** The URL that streams a stored file (the signed-in user's cookie decides access). */
export const fileUrl = (key: string) => `/api/files/${key.split('/').map(encodeURIComponent).join('/')}`;

/**
 * Uploads one file with `POST /api/files`. The browser sends its own SHA-256 so the server can refuse a damaged
 * upload; one mutation id per call makes a retried request return the first answer.
 */
export async function uploadFile(purpose: FilePurpose, file: File, signal?: AbortSignal): Promise<UploadedFile> {
  const form = new FormData();
  form.set('purpose', purpose);
  form.set('sha256', await sha256Hex(await file.arrayBuffer()));
  form.set('file', file);
  let response: Response;
  try {
    response = await fetch('/api/files', { method: 'POST', body: form, credentials: 'same-origin', signal, headers: { 'X-Client-Mutation-Id': newId() } });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network_error');
  }
  const envelope = (await response.json().catch(() => null)) as { ok?: boolean; data?: UploadedFile; error?: { code?: string; params?: Record<string, unknown> } } | null;
  if (envelope?.ok === true && envelope.data) return envelope.data;
  throw new ApiError(envelope?.error?.code ?? 'bad_response', envelope?.error?.params ?? {}, response.status);
}

/** Deletes a file nothing refers to (`file_in_use` otherwise). */
export async function deleteStoredFile(key: string): Promise<void> {
  const response = await fetch(fileUrl(key), { method: 'DELETE', credentials: 'same-origin', headers: { 'X-Client-Mutation-Id': newId(), Accept: 'application/json' } });
  const envelope = (await response.json().catch(() => null)) as { ok?: boolean; error?: { code?: string; params?: Record<string, unknown> } } | null;
  if (envelope?.ok !== true) throw new ApiError(envelope?.error?.code ?? 'bad_response', envelope?.error?.params ?? {}, response.status);
}
