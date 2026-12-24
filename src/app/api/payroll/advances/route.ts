import { apiRoute } from '@/lib/api/route';
import { advanceInput } from '@/modules/payroll/lib/advance';
import { createAdvance, listAdvances } from '@/modules/payroll/server/advances';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.advances' }, (c) => listAdvances(c.tx));
export const POST = apiRoute({ permission: 'payroll.advances', withTx: true, body: advanceInput }, (c) => createAdvance(c.tx, c.body, c));
