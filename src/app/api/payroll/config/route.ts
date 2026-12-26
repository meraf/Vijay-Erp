import { apiRoute } from '@/lib/api/route';
import { payrollConfig } from '@/modules/payroll/server/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.view' }, (c) => payrollConfig(c.tx));
