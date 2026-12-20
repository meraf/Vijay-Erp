import { countCreateRoute, countsListRoute } from '@/modules/inventory/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = countsListRoute;
export const POST = countCreateRoute;
