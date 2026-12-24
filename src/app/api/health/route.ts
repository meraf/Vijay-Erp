import { sql } from 'drizzle-orm';
import { db } from '@/db/client';
import { migrationState } from '@/modules/system/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

/** Public liveness probe. `?deep=1` also pings the database. */
export async function GET(request: Request) {
  const deep = new URL(request.url).searchParams.get('deep') === '1';
  if (deep) {
    try {
      await db.execute(sql`select 1`);
      if ((await migrationState()).code === 'pending') {
        return Response.json({ ok: false, error: { code: 'migrations_pending', params: {} } }, { status: 503, headers });
      }
    } catch {
      return Response.json({ ok: false, error: { code: 'database_unreachable', params: {} } }, { status: 503, headers });
    }
  }
  return Response.json({ ok: true, data: { status: 'up', database: deep ? 'up' : 'not_checked', time: new Date().toISOString() } }, { headers });
}
