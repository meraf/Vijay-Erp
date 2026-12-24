import type { HeadOfficeStatus } from '@/modules/offline/lib/save-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  let data: HeadOfficeStatus = { headOffice: 'not_configured', lastSyncedAt: null, pending: 0 };
  if (process.env.APP_ROLE === 'site' && process.env.SYNC_ENABLED === 'true') {
    try {
      const { db } = await import('@/db/client');
      const { readOverview } = await import('@/modules/sync/server/status');
      data = (await readOverview(db)).status;
    } catch {
      data = { headOffice: 'unreachable', lastSyncedAt: null, pending: 0 };
    }
  }
  return Response.json({ ok: true, data }, { headers: { 'Cache-Control': 'no-store' } });
}
