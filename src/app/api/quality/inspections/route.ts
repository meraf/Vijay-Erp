import { inspectionCreateRoute, inspectionsListRoute } from '@/modules/quality/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = inspectionsListRoute;
export const POST = inspectionCreateRoute;
