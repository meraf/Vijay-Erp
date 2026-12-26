import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { createPeriod, deletePeriod, listPeriods } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const body = z.object({ name: z.string().trim().min(1).max(80), from: z.iso.date(), to: z.iso.date() }).refine((v) => v.to >= v.from, { path: ['to'] });
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listPeriods(c.tx));
export const POST = apiRoute({ permission: 'payroll.run', withTx: true, body }, (c) => createPeriod(c.tx, c.body, c));
export const DELETE = apiRoute({ permission: 'payroll.run', withTx: true, body: z.object({ id: z.uuid() }) }, (c) => deletePeriod(c.tx, c.body.id, c));
