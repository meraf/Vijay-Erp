import { categoriesListRoute, categoriesCreateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = categoriesListRoute;
export const POST = categoriesCreateRoute;
