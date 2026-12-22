import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { OcrError } from '@/modules/ocr/server/service';

export const runtime = 'nodejs';
export const POST = apiRoute({ permission: 'ocr.read', raw: true, maxBodyBytes: 4_100_000 }, async (c) => {
  const env = serverEnv();
  const form = await c.request.formData().catch(() => null);
  if (!form || !env.OCR_WORKER_URL) throw new OcrError('worker_unavailable', {}, 503);
  const res = await fetch(`${env.OCR_WORKER_URL}/read`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(20_000),
    headers: env.OCR_WORKER_TOKEN ? { Authorization: `Bearer ${env.OCR_WORKER_TOKEN}` } : {},
  }).catch(() => null);
  if (!res?.ok) throw new OcrError('worker_unavailable', {}, 503);
  return res.json();
});
