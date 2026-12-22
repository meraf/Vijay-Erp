import type { OcrConfig, RawRead, ReadRequest } from './index';

/** Protocol: POST /read multipart {file, kind, roi?} -> RawRead. */
export async function readOnWorker(req: ReadRequest, config: OcrConfig): Promise<RawRead> {
  const form = new FormData();
  form.set('file', req.image, 'frame.jpg');
  form.set('kind', req.kind);
  if (req.roi) form.set('roi', JSON.stringify(req.roi));
  const direct = config.workerAccess === 'browser';
  const res = await fetch(direct ? `${config.workerUrl}/read` : '/api/ocr/worker', {
    method: 'POST', body: form, signal: AbortSignal.timeout(20_000),
    headers: direct && config.workerToken ? { Authorization: `Bearer ${config.workerToken}` } : { 'x-client-mutation-id': crypto.randomUUID() },
  });
  if (!res.ok) throw new Error('worker_unavailable');
  const body = await res.json();
  return direct ? body : body.data;
}
