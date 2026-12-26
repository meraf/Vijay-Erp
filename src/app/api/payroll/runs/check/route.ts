import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { checkAttendance } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const POST = apiRoute({ permission: 'payroll.run', withTx: true, body: z.object({ periodId: z.uuid() }) }, (c) => checkAttendance(c.tx, c.body.periodId, c));
