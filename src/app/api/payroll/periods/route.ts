import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { createPeriod, listPeriods } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const body = z.object({ name: z.string().trim().min(1).max(80), from: z.string().date(), to: z.string().date() }).refine((v) => v.to >= v.from, { path: ['to'] });
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listPeriods(c.tx));
export const POST = apiRoute({ permission: 'payroll.run', withTx: true, body }, (c) => createPeriod(c.tx, c.body, c));
