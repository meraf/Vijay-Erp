import { serverEnv } from '@/config/env';
import { z } from 'zod';
import { db } from '@/db/client';
import { apiRoute } from '@/lib/api/route';
import { insightDays, insightRange } from '@/modules/dashboard/server/insights';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const query = z.object({ from: z.string().optional(), to: z.string().optional(), shift: z.uuid().optional() });

export const GET = apiRoute({ permission: 'weighbridge.reports', query }, async (c) => {
  const ex = db as unknown as Executor;
  const timeZone = serverEnv().DEFAULT_TIMEZONE;
  const range = insightRange(c.query.from, c.query.to, timeZone);
  const [days, shifts] = await Promise.all([
    insightDays(ex, { ...range, shift: c.query.shift }, timeZone),
    rows<{ id: string; names: Record<string, string> }>(ex, sql`SELECT id, names FROM shifts WHERE active ORDER BY start_time`),
  ]);
  return { ...range, days, shifts };
});
