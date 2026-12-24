import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { calculateRun, listRuns } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const body = z.object({
  periodId: z.string().uuid(), hoursPerDay: z.string().regex(/^([1-9]|1\d|2[0-4])(\.\d{1,2})?$/),
  places: z.number().int().min(0).max(3), mode: z.enum(['half_up', 'up', 'down']),
  exclusions: z.array(z.object({ key: z.string().max(60), reason: z.string().trim().min(3).max(300) })).max(2000),
});
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listRuns(c.tx));
export const POST = apiRoute({ permission: 'payroll.run', withTx: true, body }, (c) => calculateRun(c.tx, c.body, c));
