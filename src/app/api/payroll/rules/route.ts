import { apiRoute } from '@/lib/api/route';
import { listRules, saveVersion, versionInput } from '@/modules/payroll/server/setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => listRules(c.tx));
export const POST = apiRoute({ permission: 'payroll.rules', withTx: true, body: versionInput }, (c) => saveVersion(c.tx, c.body, c));
