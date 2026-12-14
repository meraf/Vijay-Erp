import type { HeadOfficeStatus } from '@/modules/offline/lib/save-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** No sync engine exists until Chapter 15, so head office is truthfully not configured. */
export async function GET() {
  const data: HeadOfficeStatus = { headOffice: 'not_configured', lastSyncedAt: null, pending: 0 };
  return Response.json({ ok: true, data }, { headers: { 'Cache-Control': 'no-store' } });
}
