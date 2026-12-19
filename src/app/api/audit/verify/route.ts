import { auditVerifyRoute } from '@/modules/audit/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const POST = auditVerifyRoute;
