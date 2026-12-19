import { itemsListRoute, itemsCreateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = itemsListRoute;
export const POST = itemsCreateRoute;
