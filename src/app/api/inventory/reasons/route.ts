import { reasonCreateRoute, reasonsListRoute } from '@/modules/inventory/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = reasonsListRoute;
export const POST = reasonCreateRoute;
