import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { proxyRead } from '@/modules/ocr/server/worker-proxy';

export const runtime = 'nodejs';
/** Server proxy to the OCR worker; the token stays on the server. A read changes nothing, so it is not replayed. */
export const POST = apiRoute({ permission: 'ocr.read', raw: true, idempotent: false, maxBodyBytes: 4_100_000 }, async (c) =>
  proxyRead(await c.request.formData().catch(() => null), serverEnv()),
);
