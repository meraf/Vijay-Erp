import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { approveRun } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const body = z.object({ id: z.string().uuid() });
export const POST = apiRoute({ permission: 'payroll.approve', withTx: true, body }, (c) => approveRun(c.tx, c.body.id, c));
