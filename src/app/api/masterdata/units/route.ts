import { unitsListRoute, unitsCreateRoute } from '@/modules/masterdata/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = unitsListRoute;
export const POST = unitsCreateRoute;
