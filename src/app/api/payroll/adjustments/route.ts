import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { adjustmentInput } from '@/modules/payroll/lib/adjustment';
import { createAdjustment, listAdjustments, removeAdjustment } from '@/modules/payroll/server/adjustments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listAdjustments(c.tx));
export const POST = apiRoute({ permission: 'payroll.adjust', withTx: true, body: adjustmentInput }, (c) => createAdjustment(c.tx, c.body, c));
export const DELETE = apiRoute({ permission: 'payroll.adjust', withTx: true, body: z.object({ id: z.uuid() }) }, (c) => removeAdjustment(c.tx, c.body.id, c));
