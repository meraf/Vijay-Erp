import { z } from 'zod';
import { newId } from '@/lib/ids';
import type { OcrConfig, RawRead, ReadRequest } from './index';

/** Talks to `services/ocr-worker`. Used by the browser (direct mode) and by the ERP's server proxy. */
export type WorkerErrorCode =
  | 'worker_unavailable' | 'worker_unauthorized' | 'worker_busy' | 'worker_rejected' | 'worker_not_configured' | 'invalid_upload';

export class WorkerError extends Error {
  constructor(public readonly code: WorkerErrorCode, public readonly status = 503, public readonly params: Record<string, unknown> = {}) {
    super(code);
    this.name = 'WorkerError';
  }
}

export interface WorkerHealth {
  status: 'ok' | 'unauthorized' | 'unreachable' | 'not_configured';
  engine?: string;
  engineVersion?: string;
  ms?: number;
}

type Fetch = typeof fetch;

const unit = z.number().min(0).max(1);
export const rawReadSchema = z.object({
  engine: z.string().min(1).max(60),
  engineVersion: z.string().min(1).max(60),
  candidates: z.array(z.object({
    text: z.string().max(100),
    confidence: unit,
    characters: z.array(z.object({ char: z.string(), confidence: unit })).optional(),
    sources: z.array(z.string().max(30)).max(8).optional(),
    bbox: z.object({ x: unit, y: unit, w: unit, h: unit }).optional(),
  })).max(20),
});

export const workerEndpoint = (base: string, path: '/read' | '/health') => `${base.replace(/\/+$/, '')}${path}`;
const bearer = (token?: string): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

/** The ERP answers 502 for a rejected token: a 401 would sign the operator out. */
export function workerFailure(status: number): WorkerError {
  if (status === 401) return new WorkerError('worker_unauthorized', 502);
  if (status === 503) return new WorkerError('worker_busy', 503);
  if (status === 400 || status === 413 || status === 422) return new WorkerError('worker_rejected', 422);
  return new WorkerError('worker_unavailable', 503);
}

export function buildReadForm(req: ReadRequest): FormData {
  const form = new FormData();
  form.set('file', req.image, 'frame.jpg');
  form.set('kind', req.kind);
  if (req.roi) form.set('roi', JSON.stringify(req.roi));
  if (req.hints) form.set('hints', JSON.stringify(req.hints));
  return form;
}

/** POST /read with the bearer token. */
export async function callWorkerRead(base: string, token: string | undefined, form: FormData, fetchImpl: Fetch = fetch): Promise<RawRead> {
  const res = await fetchImpl(workerEndpoint(base, '/read'), {
    method: 'POST', body: form, headers: bearer(token), signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!res) throw new WorkerError('worker_unavailable');
  if (!res.ok) throw workerFailure(res.status);
  const parsed = rawReadSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new WorkerError('worker_unavailable');
  return parsed.data;
}

/** GET /health. The worker also reports whether the token sent with it is the right one. */
export async function checkWorker(base: string, token: string | undefined, fetchImpl: Fetch = fetch): Promise<WorkerHealth> {
  const started = Date.now();
  const res = await fetchImpl(workerEndpoint(base, '/health'), {
    headers: bearer(token), cache: 'no-store', signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  const body = res?.ok ? await res.json().catch(() => null) : null;
  if (!body || body.ok !== true) return { status: 'unreachable' };
  return {
    status: !token || body.auth === 'rejected' ? 'unauthorized' : 'ok',
    engine: String(body.engine ?? ''),
    engineVersion: String(body.engineVersion ?? ''),
    ms: Date.now() - started,
  };
}

/** Protocol: POST /read multipart {file, kind, roi?, hints?} -> RawRead. */
export async function readOnWorker(req: ReadRequest, config: OcrConfig): Promise<RawRead> {
  const form = buildReadForm(req);
  if (config.workerAccess === 'browser') {
    if (!config.workerUrl) throw new WorkerError('worker_not_configured');
    return callWorkerRead(config.workerUrl, config.workerToken, form);
  }
  const res = await fetch('/api/ocr/read', {
    method: 'POST', body: form, credentials: 'same-origin', signal: AbortSignal.timeout(25_000),
    headers: { 'x-client-mutation-id': newId() },
  }).catch(() => null);
  const envelope = await res?.json().catch(() => null);
  if (envelope?.ok) return envelope.data as RawRead;
  throw new WorkerError(envelope?.error?.code ?? 'worker_unavailable', res?.status ?? 503);
}
