import type { Method, MutationError } from './types';

export interface RecordRequest { route: string; method: Method; body: unknown; mutationId: string }
export interface BlobRequest {
  route: string;
  mutationId: string;
  data: Blob;
  mime: string;
  fileName: string;
  sha256: string;
  fields: Record<string, string>;
  onProgress?: (loaded: number, total: number) => void;
}
export type SendResult =
  | { kind: 'ok'; data: unknown }
  | { kind: 'retry'; error: MutationError; unreachable: boolean }
  | { kind: 'auth'; error: MutationError }
  | { kind: 'rejected'; error: MutationError };
export interface Transport {
  record(request: RecordRequest): Promise<SendResult>;
  blob(request: BlobRequest): Promise<SendResult>;
}

const RETRY_CODES = new Set(['mutation_in_progress', 'checksum_mismatch']);
const PERMANENT: Record<number, string> = {
  400: 'rejected', 403: 'forbidden', 404: 'not_found', 405: 'rejected',
  409: 'conflict', 413: 'payload_too_large', 415: 'rejected', 422: 'validation_failed',
};
interface Envelope { ok: boolean; data?: unknown; error?: MutationError }
const isEnvelope = (body: unknown): body is Envelope => typeof body === 'object' && body !== null && typeof (body as Envelope).ok === 'boolean';

/** Success needs our `{ ok: true }` envelope, so a captive portal's 200 page is never mistaken for it. */
export function classify(status: number, body: unknown): SendResult {
  if (status === 401) return { kind: 'auth', error: { code: 'auth_required' } };
  const envelope = isEnvelope(body) ? body : null;
  if (envelope?.ok && status >= 200 && status < 300) return { kind: 'ok', data: envelope.data };
  const error = envelope?.error?.code ? envelope.error : null;
  const transient = status >= 500 || status === 408 || status === 425 || status === 429;
  if (error && !transient && !RETRY_CODES.has(error.code)) return { kind: 'rejected', error };
  if (!error && PERMANENT[status]) return { kind: 'rejected', error: { code: PERMANENT[status] } };
  return {
    kind: 'retry',
    unreachable: !error && [502, 503, 504].includes(status),
    error: error ?? { code: status >= 500 ? 'server_error' : 'unexpected_response' },
  };
}

export interface FetchTransportOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  onReachable?: () => void;
  onUnreachable?: () => void;
}
interface Raw { status: number; body: unknown }

function xhrUpload(route: string, form: FormData, mutationId: string, timeoutMs: number, onProgress: NonNullable<BlobRequest['onProgress']>) {
  return new Promise<Raw>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', route);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('X-Client-Mutation-Id', mutationId);
    xhr.upload.onprogress = (e) => onProgress(e.loaded, e.total);
    xhr.onload = () => {
      let body: unknown = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* not our envelope */ }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new TypeError('network_error'));
    xhr.ontimeout = () => reject(new DOMException('timeout', 'TimeoutError'));
    xhr.send(form);
  });
}

export function createFetchTransport(options: FetchTransportOptions = {}): Transport {
  const { timeoutMs = 30_000, onReachable, onUnreachable } = options;
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const request = async (route: string, init: RequestInit, timeout: number): Promise<Raw> => {
    const response = await doFetch(route, { ...init, signal: AbortSignal.timeout(timeout) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  async function send(perform: () => Promise<Raw>): Promise<SendResult> {
    try {
      const { status, body } = await perform();
      if (status < 500) onReachable?.();
      return classify(status, body);
    } catch (error) {
      onUnreachable?.();
      const timedOut = (error as Error).name === 'TimeoutError';
      return { kind: 'retry', unreachable: true, error: { code: timedOut ? 'timeout' : 'network_error' } };
    }
  }
  return {
    record: ({ route, method, body, mutationId }) =>
      send(() => request(route, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Mutation-Id': mutationId }, body: JSON.stringify(body) }, timeoutMs)),
    blob: ({ route, mutationId, data, mime, fileName, sha256, fields, onProgress }) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.set(name, value);
      form.set('sha256', sha256);
      form.set('file', new Blob([data], { type: mime }), fileName);
      const uploadTimeout = timeoutMs * 4;
      return send(() => onProgress && typeof XMLHttpRequest !== 'undefined'
        ? xhrUpload(route, form, mutationId, uploadTimeout, onProgress)
        : request(route, { method: 'POST', headers: { 'X-Client-Mutation-Id': mutationId }, body: form }, uploadTimeout));
    },
  };
}
