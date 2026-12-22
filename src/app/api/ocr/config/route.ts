import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { clientOcrConfig } from '@/modules/ocr/server/worker-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'ocr.read' }, async () => clientOcrConfig(serverEnv()));
