import { itemGetRoute, itemUpdateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = itemGetRoute;
export const PATCH = itemUpdateRoute;
