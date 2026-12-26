import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { systemChecks } from '@/modules/system/server';
import { recentErrors } from '@/modules/system/server/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Only listed, non-secret facts: never dump the environment. */
export const GET = apiRoute({ permission: 'system.view' }, async (c) => {
  const env = serverEnv();
  const report = {
    generatedAt: c.now, node: process.version, uptimeSeconds: Math.round(process.uptime()), memory: process.memoryUsage(),
    config: { target: env.BUILD_TARGET, role: env.APP_ROLE, ocr: env.OCR_DRIVER, sync: env.SYNC_ENABLED },
    checks: await systemChecks(), errors: await recentErrors(100),
  };
  return new Response(JSON.stringify(report, null, 2), {
    headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="diagnostics.json"', 'Cache-Control': 'no-store' },
  });
});
