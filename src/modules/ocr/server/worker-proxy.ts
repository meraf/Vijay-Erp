import { callWorkerRead, checkWorker, WorkerError, type WorkerHealth } from '@/adapters/ocr/worker';
import type { OcrClientConfig } from '../client';

export interface WorkerEnv {
  OCR_DRIVER: 'browser' | 'worker';
  OCR_WORKER_ACCESS: 'server' | 'browser';
  OCR_WORKER_URL?: string;
  OCR_WORKER_TOKEN?: string;
}

const MAX_FILE_BYTES = 4_000_000;
const KINDS = new Set(['plate', 'weight', 'text']);

/**
 * What a signed-in reader needs to choose a driver. The address and token leave the server only in
 * `browser` access mode, where the workstation calls the worker itself.
 */
export function clientOcrConfig(env: WorkerEnv): OcrClientConfig {
  const direct = env.OCR_WORKER_ACCESS === 'browser' && !!env.OCR_WORKER_URL;
  return {
    driver: env.OCR_DRIVER,
    workerAccess: env.OCR_WORKER_ACCESS,
    workerConfigured: !!env.OCR_WORKER_URL,
    ...(direct ? { workerUrl: env.OCR_WORKER_URL, workerToken: env.OCR_WORKER_TOKEN } : {}),
  };
}

/** Copies only the fields the worker understands, after checking them. */
export function forwardableForm(input: FormData | null): FormData {
  const file = input?.get('file');
  const kind = input?.get('kind');
  if (!(file instanceof Blob) || !file.size || file.size > MAX_FILE_BYTES || typeof kind !== 'string' || !KINDS.has(kind)) {
    throw new WorkerError('invalid_upload', 400);
  }
  const out = new FormData();
  out.set('file', file, 'frame.jpg');
  out.set('kind', kind);
  for (const key of ['roi', 'hints']) {
    const value = input!.get(key);
    if (typeof value === 'string' && value.length <= 500) out.set(key, value);
  }
  return out;
}

export async function proxyRead(input: FormData | null, env: WorkerEnv, fetchImpl: typeof fetch = fetch) {
  if (!env.OCR_WORKER_URL) throw new WorkerError('worker_not_configured');
  return callWorkerRead(env.OCR_WORKER_URL, env.OCR_WORKER_TOKEN, forwardableForm(input), fetchImpl);
}

export async function proxyHealth(env: WorkerEnv, fetchImpl: typeof fetch = fetch): Promise<WorkerHealth> {
  if (!env.OCR_WORKER_URL) return { status: 'not_configured' };
  return checkWorker(env.OCR_WORKER_URL, env.OCR_WORKER_TOKEN, fetchImpl);
}
