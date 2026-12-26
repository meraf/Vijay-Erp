import { apiRoute } from '@/lib/api/route';
import type { HeadOfficeStatus } from '@/modules/offline/lib/save-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Signed-in users only. Polled by the header, so it also answers while a password change is pending. */
export const GET = apiRoute({ allowPasswordChange: true }, async (c): Promise<HeadOfficeStatus> => {
  if (process.env.APP_ROLE !== 'site' || process.env.SYNC_ENABLED !== 'true') return { headOffice: 'not_configured', lastSyncedAt: null, pending: 0 };
  try {
    const { readOverview } = await import('@/modules/sync/server/status');
    return (await readOverview(c.tx)).status;
  } catch {
    return { headOffice: 'unreachable', lastSyncedAt: null, pending: 0 };
  }
});
