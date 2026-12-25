import { apiRoute } from '@/lib/api/route';
import { preview, previewInput } from '@/modules/payroll/server/setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const POST = apiRoute({ permission: 'payroll.rules', body: previewInput }, async (c) => preview(c.body));
