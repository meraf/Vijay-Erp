import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { calculateRun, listRuns } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Rounding and hours per day come from the settings, never from the browser. */
const body = z.object({
  periodId: z.uuid(),
  exclusions: z.array(z.object({ key: z.string().max(60), reason: z.string().trim().min(3).max(300) })).max(2000).default([]),
});
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listRuns(c.tx));
export const POST = apiRoute({ permission: 'payroll.run', withTx: true, body }, (c) => calculateRun(c.tx, c.body, c));
