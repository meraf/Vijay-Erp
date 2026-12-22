import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { proxyHealth } from '@/modules/ocr/server/worker-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'ocr.diagnostics' }, async () => proxyHealth(serverEnv()));
