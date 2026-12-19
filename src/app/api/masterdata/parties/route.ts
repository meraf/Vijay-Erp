import { partiesListRoute, partiesCreateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = partiesListRoute;
export const POST = partiesCreateRoute;
