import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { runDetail } from '@/modules/payroll/server/view';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.view', query: z.object({ periodId: z.uuid() }) }, (c) => runDetail(c.tx, c.query.periodId, c.now));
