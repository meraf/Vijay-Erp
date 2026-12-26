import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { adjustmentOptions } from '@/modules/payroll/server/adjustments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.adjust', query: z.object({ periodId: z.uuid() }) }, (c) => adjustmentOptions(c.tx, c.query.periodId));
