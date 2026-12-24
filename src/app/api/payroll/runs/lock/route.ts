import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { lockRun } from '@/modules/payroll/server/runs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const body = z.object({ id: z.string().uuid() });
export const POST = apiRoute({ permission: 'payroll.lock', withTx: true, body }, (c) => lockRun(c.tx, c.body.id, c));
